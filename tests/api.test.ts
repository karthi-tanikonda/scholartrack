import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import ExcelJS from 'exceljs';
import { initDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

interface TestServer {
  baseUrl: string;
  close: () => Promise<void>;
}

async function startTestServer(): Promise<TestServer> {
  const db = await initDatabase(':memory:');
  const app = createApp(db);

  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
      db.close();
    },
  };
}

async function api(
  baseUrl: string,
  endpoint: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: Record<string, any> }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers['Authorization'] = `Bearer ${options.token}`;

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, data };
}

async function signupUser(baseUrl: string, name: string, email: string) {
  const res = await api(baseUrl, '/api/auth/signup', {
    method: 'POST',
    body: { name, email, password: 'password123' },
  });
  assert.equal(res.status, 201);
  return { user: res.data.user, token: res.data.token as string };
}

test('Phase 1-3 Full Integration: RBAC, Atomic Capacity Invites, Workspace, Research & Mentor Suite', async () => {
  const srv = await startTestServer();
  try {
    const adminMember = await signupUser(srv.baseUrl, 'Admin Member', 'am@uni.edu');
    const user2 = await signupUser(srv.baseUrl, 'Member Two', 'm2@uni.edu');
    const user3 = await signupUser(srv.baseUrl, 'Member Three', 'm3@uni.edu');
    const mentor1 = await signupUser(srv.baseUrl, 'Guide One', 'g1@uni.edu');
    const outsider = await signupUser(srv.baseUrl, 'Outsider', 'out@uni.edu');

    // 1. Admin creates room choosing "member" self-role (max_members = 2, max_guides = 1)
    const createRes = await api(srv.baseUrl, '/api/teams', {
      method: 'POST',
      token: adminMember.token,
      body: {
        name: 'Team Alpha',
        description: 'ML Systems Project',
        deadline: '2027-02-01',
        max_members: 2,
        max_guides: 1,
        admin_role: 'member',
      },
    });
    assert.equal(createRes.status, 201);
    const teamId = createRes.data.team.id as number;
    const memberInvite = createRes.data.inviteLinks.find((l: any) => l.role_type === 'member');
    const guideInvite = createRes.data.inviteLinks.find((l: any) => l.role_type === 'guide');
    assert.ok(memberInvite && guideInvite);

    // Verify 1 member seat already occupied by adminMember, 1 remaining
    const teamDetail = await api(srv.baseUrl, `/api/teams/${teamId}`, {
      token: adminMember.token,
    });
    assert.equal(teamDetail.data.team.member_count, 1);
    assert.equal(teamDetail.data.team.guide_count, 0);

    // 2. Concurrent atomic race for the final member seat (user2 vs user3)
    const [r1, r2] = await Promise.all([
      api(srv.baseUrl, `/api/invites/member/${memberInvite.token}/redeem`, {
        method: 'POST',
        token: user2.token,
      }),
      api(srv.baseUrl, `/api/invites/member/${memberInvite.token}/redeem`, {
        method: 'POST',
        token: user3.token,
      }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    const failedResp = r1.status === 409 ? r1 : r2;
    const succeededUser = r1.status === 200 ? user2 : user3;
    const blockedUser = r1.status === 200 ? user3 : user2;
    assert.equal(
      failedResp.data.error,
      'This invite link has reached its maximum capacity.'
    );

    // 3. Duplicate join guard: existing member opens full link -> redirects without consuming seat
    const dupRes = await api(
      srv.baseUrl,
      `/api/invites/member/${memberInvite.token}/redeem`,
      { method: 'POST', token: succeededUser.token }
    );
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.data.status, 'already_member');

    // 4. Role collision guard: existing member tries guide invite link -> 409 ROLE_COLLISION
    const collisionRes = await api(
      srv.baseUrl,
      `/api/invites/guide/${guideInvite.token}/redeem`,
      { method: 'POST', token: succeededUser.token }
    );
    assert.equal(collisionRes.status, 409);
    assert.equal(collisionRes.data.code, 'ROLE_COLLISION');

    // 5. Guide joins via guide invite link
    const guideJoin = await api(
      srv.baseUrl,
      `/api/invites/guide/${guideInvite.token}/redeem`,
      { method: 'POST', token: mentor1.token }
    );
    assert.equal(guideJoin.status, 200);

    // 6. Admin Pause/Resume & Regenerate & Remove Member frees seat
    const pauseRes = await api(srv.baseUrl, `/api/teams/${teamId}/invites/member`, {
      method: 'PATCH',
      token: adminMember.token,
      body: { is_active: false },
    });
    assert.equal(pauseRes.status, 200);
    const joinPaused = await api(
      srv.baseUrl,
      `/api/invites/member/${memberInvite.token}/redeem`,
      { method: 'POST', token: blockedUser.token }
    );
    assert.equal(joinPaused.status, 403);

    await api(srv.baseUrl, `/api/teams/${teamId}/invites/member`, {
      method: 'PATCH',
      token: adminMember.token,
      body: { is_active: true },
    });

    const regenRes = await api(
      srv.baseUrl,
      `/api/teams/${teamId}/invites/member/regenerate`,
      { method: 'POST', token: adminMember.token }
    );
    assert.equal(regenRes.status, 200);
    const newMemberToken = regenRes.data.inviteLink.token as string;
    assert.notEqual(newMemberToken, memberInvite.token);

    // Old token must fail 404
    const oldTokenTry = await api(
      srv.baseUrl,
      `/api/invites/member/${memberInvite.token}/redeem`,
      { method: 'POST', token: blockedUser.token }
    );
    assert.equal(oldTokenTry.status, 404);

    // Remove succeededUser -> frees 1 seat -> blockedUser can join with new token!
    const rosterRes = await api(srv.baseUrl, `/api/teams/${teamId}`, {
      token: adminMember.token,
    });
    const targetMembership = rosterRes.data.roster.find(
      (m: any) => m.user_id === succeededUser.user.id
    );
    const delMember = await api(
      srv.baseUrl,
      `/api/teams/${teamId}/members/${targetMembership.id}`,
      { method: 'DELETE', token: adminMember.token }
    );
    assert.equal(delMember.status, 200);

    const replacementJoin = await api(
      srv.baseUrl,
      `/api/invites/member/${newMemberToken}/redeem`,
      { method: 'POST', token: blockedUser.token }
    );
    assert.equal(replacementJoin.status, 200);

    // 7. Team Isolation & RBAC checks
    const outsiderRes = await api(srv.baseUrl, `/api/teams/${teamId}/tasks`, {
      token: outsider.token,
    });
    assert.equal(outsiderRes.status, 403);

    const guideWriteTask = await api(srv.baseUrl, `/api/teams/${teamId}/tasks`, {
      method: 'POST',
      token: mentor1.token,
      body: { title: 'Guide cannot write tasks directly' },
    });
    assert.equal(guideWriteTask.status, 403);

    // 8. Phase 2: Milestones, Tasks, Research, Check-ins
    const msRes = await api(srv.baseUrl, `/api/teams/${teamId}/milestones`, {
      method: 'POST',
      token: adminMember.token,
      body: {
        title: 'Phase 1 Prototype',
        description: 'Core architecture',
        status: 'In Progress',
        planned_start: '2026-12-01',
        planned_end: '2026-12-20',
      },
    });
    assert.equal(msRes.status, 201);
    const milestoneId = msRes.data.milestone.id as number;

    const taskRes = await api(srv.baseUrl, `/api/teams/${teamId}/tasks`, {
      method: 'POST',
      token: blockedUser.token,
      body: {
        milestone_id: milestoneId,
        title: 'Write unit tests',
        status: 'Blocked',
        blocker_reason: 'Waiting for dataset',
        assignee_id: blockedUser.user.id,
        due_date: '2026-12-10',
        attachment_links: [{ label: 'Repo', url: 'https://github.com/demo/repo' }],
      },
    });
    assert.equal(taskRes.status, 201);
    const taskId = taskRes.data.task.id as number;

    const completeRes = await api(srv.baseUrl, `/api/teams/${teamId}/tasks/${taskId}`, {
      method: 'PATCH',
      token: blockedUser.token,
      body: { status: 'Completed' },
    });
    assert.equal(completeRes.status, 200);
    assert.ok(completeRes.data.task.completed_at);

    const paperRes = await api(srv.baseUrl, `/api/teams/${teamId}/research`, {
      method: 'POST',
      token: adminMember.token,
      body: {
        resource_type: 'Research Paper',
        title: 'Attention Is All You Need',
        url: 'https://arxiv.org/abs/1706.03762',
        description: 'Introduces Transformer architecture',
        authors: 'Ashish Vaswani, Noam Shazeer',
        year_published: 2017,
        research_gap: 'Quadratic memory complexity in long sequences',
        status: 'Reviewed',
        relevance: 'High',
      },
    });
    assert.equal(paperRes.status, 201);
    assert.equal(paperRes.data.resource.added_by, adminMember.user.id);
    assert.equal(paperRes.data.resource.reviewed_by, adminMember.user.id);

    // Generalized non-paper resource (YouTube / Video) added as Need to Read without research_gap
    const videoRes = await api(srv.baseUrl, `/api/teams/${teamId}/research`, {
      method: 'POST',
      token: adminMember.token,
      body: {
        resource_type: 'YouTube / Video',
        title: 'Stanford CS224N Transformer Lecture',
        url: 'https://youtube.com/watch?v=demo123',
        description: 'Visual walkthrough of multi-head attention.',
        status: 'Need to Read',
      },
    });
    assert.equal(videoRes.status, 201);
    assert.equal(videoRes.data.resource.resource_type, 'YouTube / Video');
    assert.equal(videoRes.data.resource.reviewed_by, null);

    // Marking as Reviewed without research_gap should return 400
    const badReviewMark = await api(
      srv.baseUrl,
      `/api/teams/${teamId}/research/${videoRes.data.resource.id}`,
      {
        method: 'PATCH',
        token: adminMember.token,
        body: { status: 'Reviewed' },
      }
    );
    assert.equal(badReviewMark.status, 400);

    // Marking as Reviewed WITH gap/takeaway succeeds and captures reviewed_by
    const goodReviewMark = await api(
      srv.baseUrl,
      `/api/teams/${teamId}/research/${videoRes.data.resource.id}`,
      {
        method: 'PATCH',
        token: adminMember.token,
        body: {
          status: 'Reviewed',
          research_gap: 'Covers encoder-decoder attention but skips flash-attention kernels.',
        },
      }
    );
    assert.equal(goodReviewMark.status, 200);
    assert.equal(goodReviewMark.data.resource.reviewed_by, adminMember.user.id);

    // Every participant in the team (including Project Guides) can upload resources; outsiders cannot
    const guideResourceRes = await api(srv.baseUrl, `/api/teams/${teamId}/research`, {
      method: 'POST',
      token: mentor1.token,
      body: {
        resource_type: 'Website / Article',
        title: 'Mentor Recommended Survey',
        url: 'https://distill.pub/demo',
        description: 'Recommended reading from guide.',
        status: 'Need to Read',
      },
    });
    assert.equal(guideResourceRes.status, 201);
    assert.equal(guideResourceRes.data.resource.added_by, mentor1.user.id);

    const outsiderResourceRes = await api(srv.baseUrl, `/api/teams/${teamId}/research`, {
      method: 'POST',
      token: outsider.token,
      body: {
        resource_type: 'Website / Article',
        title: 'Unauthorized',
        url: 'https://example.com',
        description: 'Should fail',
      },
    });
    assert.equal(outsiderResourceRes.status, 403);

    // 9. Phase 3: Mentor Overview, Analytics, Reviews, MoM Convert-to-Task, Status Report
    const mentorOverview = await api(srv.baseUrl, '/api/mentor/overview', {
      token: mentor1.token,
    });
    assert.equal(mentorOverview.status, 200);
    assert.equal(mentorOverview.data.teams.length, 1);
    assert.equal(mentorOverview.data.teams[0].progress_pct, 100);

    const reviewRes = await api(srv.baseUrl, `/api/teams/${teamId}/reviews`, {
      method: 'POST',
      token: mentor1.token,
      body: {
        target_type: 'milestone',
        target_id: milestoneId,
        decision: 'Approved',
        comment: 'Well structured prototype.',
      },
    });
    assert.equal(reviewRes.status, 201);

    const momRes = await api(srv.baseUrl, `/api/teams/${teamId}/minutes`, {
      method: 'POST',
      token: mentor1.token,
      body: {
        meeting_date: '2026-12-16',
        attendees: 'Guide One, Admin Member',
        summary: 'Discussed scaling experiments.',
        suggestions: [{ text: 'Add ablation plot to final report', assignee_id: blockedUser.user.id }],
      },
    });
    assert.equal(momRes.status, 201);
    const minuteId = momRes.data.minute.id as number;
    const sugId = momRes.data.minute.suggestions[0].id as string;

    const convertRes = await api(
      srv.baseUrl,
      `/api/teams/${teamId}/minutes/${minuteId}/suggestions/${sugId}/convert`,
      { method: 'POST', token: mentor1.token, body: {} }
    );
    assert.equal(convertRes.status, 201);
    assert.equal(convertRes.data.task.title, 'Add ablation plot to final report');

    const analyticsRes = await api(srv.baseUrl, `/api/teams/${teamId}/analytics`, {
      token: mentor1.token,
    });
    assert.equal(analyticsRes.status, 200);
    assert.equal(analyticsRes.data.gantt.length, 1);
    assert.equal(analyticsRes.data.gantt[0].approval_status, 'Approved');
    assert.equal(analyticsRes.data.donut.total, 2);

    const reportRes = await api(srv.baseUrl, `/api/teams/${teamId}/status-report`, {
      token: mentor1.token,
    });
    assert.equal(reportRes.status, 200);
    assert.equal(reportRes.data.tasks_summary.total, 2);
  } finally {
    await srv.close();
  }
});

test('Admin Self-Role Options (Guide & Admin Only) and Seat Cap Guardrails', async () => {
  const srv = await startTestServer();
  try {
    const creator = await signupUser(srv.baseUrl, 'Creator', 'creator@uni.edu');
    const guest = await signupUser(srv.baseUrl, 'Guest', 'guest@uni.edu');

    // 1. Admin joins as Guide (occupies 1 of max_guides = 1)
    const guideRoom = await api(srv.baseUrl, '/api/teams', {
      method: 'POST',
      token: creator.token,
      body: {
        name: 'Guide-Led Room',
        deadline: '2027-03-01',
        max_members: 2,
        max_guides: 1,
        admin_role: 'guide',
      },
    });
    assert.equal(guideRoom.status, 201);
    const gTeamId = guideRoom.data.team.id as number;
    const gGuideLink = guideRoom.data.inviteLinks.find((l: any) => l.role_type === 'guide');

    // Creator sees it on Mentor Overview immediately
    const overview = await api(srv.baseUrl, '/api/mentor/overview', { token: creator.token });
    assert.equal(overview.status, 200);
    assert.equal(overview.data.teams.length, 1);
    assert.equal(overview.data.teams[0].id, gTeamId);

    // Another user cannot take the guide seat because creator occupied 1/1
    const fullGuideAttempt = await api(
      srv.baseUrl,
      `/api/invites/guide/${gGuideLink.token}/redeem`,
      { method: 'POST', token: guest.token }
    );
    assert.equal(fullGuideAttempt.status, 409);
    assert.equal(
      fullGuideAttempt.data.error,
      'This invite link has reached its maximum capacity.'
    );

    // 2. Admin joins as Admin Only (occupies 0 member seats and 0 guide seats)
    const adminOnlyRoom = await api(srv.baseUrl, '/api/teams', {
      method: 'POST',
      token: creator.token,
      body: {
        name: 'Admin-Only Room',
        deadline: '2027-04-01',
        max_members: 1,
        max_guides: 1,
        admin_role: 'admin_only',
      },
    });
    assert.equal(adminOnlyRoom.status, 201);
    const aTeamId = adminOnlyRoom.data.team.id as number;
    const aDetail = await api(srv.baseUrl, `/api/teams/${aTeamId}`, { token: creator.token });
    assert.equal(aDetail.data.team.member_count, 0);
    assert.equal(aDetail.data.team.guide_count, 0);

    // Guest can still claim the 1/1 member seat
    const aMemberLink = adminOnlyRoom.data.inviteLinks.find((l: any) => l.role_type === 'member');
    const guestJoin = await api(
      srv.baseUrl,
      `/api/invites/member/${aMemberLink.token}/redeem`,
      { method: 'POST', token: guest.token }
    );
    assert.equal(guestJoin.status, 200);

    // Admin cannot lower max_members below current occupied seats (1)
    const badCap = await api(srv.baseUrl, `/api/teams/${aTeamId}/settings`, {
      method: 'PATCH',
      token: creator.token,
      body: { max_members: 0 },
    });
    assert.equal(badCap.status, 409);

    // Signup rejects mismatched confirmPassword when provided
    const mismatchSignup = await api(srv.baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: {
        name: 'Mismatch Test',
        email: 'mismatch@uni.edu',
        password: 'password123',
        confirmPassword: 'different123',
      },
    });
    assert.equal(mismatchSignup.status, 400);

    // Non-admin member cannot delete the project room; Room Admin can delete it
    const nonAdminDelete = await api(srv.baseUrl, `/api/teams/${aTeamId}`, {
      method: 'DELETE',
      token: guest.token,
    });
    assert.equal(nonAdminDelete.status, 403);

    const adminDelete = await api(srv.baseUrl, `/api/teams/${aTeamId}`, {
      method: 'DELETE',
      token: creator.token,
    });
    assert.equal(adminDelete.status, 200);

    const afterDelete = await api(srv.baseUrl, `/api/teams/${aTeamId}`, { token: creator.token });
    assert.equal(afterDelete.status, 403);
  } finally {
    await srv.close();
  }
});

test('Forgot Password & Room Admin Backup Password Reset Flows', async () => {
  const srv = await startTestServer();
  try {
    const admin = await signupUser(srv.baseUrl, 'Admin User', 'admin@uni.edu');
    const member = await signupUser(srv.baseUrl, 'Team Member', 'member@uni.edu');

    // 1. Self-service Forgot Password anti-enumeration check (non-existent email)
    const unknownRes = await api(srv.baseUrl, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'doesnotexist@uni.edu' },
    });
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownRes.data.message, 'If an account exists, a reset link has been sent.');

    // 2. Self-service Forgot Password for existing account logs reset URL locally
    const loggedLines: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      loggedLines.push(args.map(String).join(' '));
    };
    let selfRes: { status: number; data: Record<string, any> };
    try {
      selfRes = await api(srv.baseUrl, '/api/auth/forgot-password', {
        method: 'POST',
        body: { email: 'member@uni.edu' },
      });
    } finally {
      console.log = origLog;
    }

    assert.equal(selfRes.status, 200);
    assert.equal(selfRes.data.message, 'If an account exists, a reset link has been sent.');
    const resetLog = loggedLines.find((l) => l.includes('/reset-password/'));
    assert.ok(resetLog, 'Expected reset URL to be logged when SMTP is unconfigured');
    const selfToken = resetLog!.split('/reset-password/')[1].trim();
    assert.ok(selfToken.length >= 20);

    // 3. Validate token, reset password, reject reuse, and verify login with new password
    const checkValid = await api(srv.baseUrl, `/api/auth/reset-password/${selfToken}`);
    assert.equal(checkValid.status, 200);
    assert.equal(checkValid.data.valid, true);

    const doReset = await api(srv.baseUrl, `/api/auth/reset-password/${selfToken}`, {
      method: 'POST',
      body: { password: 'newpassword456' },
    });
    assert.equal(doReset.status, 200);

    // Token cannot be reused
    const reuseCheck = await api(srv.baseUrl, `/api/auth/reset-password/${selfToken}`);
    assert.equal(reuseCheck.status, 400);
    const reusePost = await api(srv.baseUrl, `/api/auth/reset-password/${selfToken}`, {
      method: 'POST',
      body: { password: 'anotherpassword' },
    });
    assert.equal(reusePost.status, 400);

    // Old password rejected, new password works
    const oldLogin = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'member@uni.edu', password: 'password123' },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'member@uni.edu', password: 'newpassword456' },
    });
    assert.equal(newLogin.status, 200);

    // 4. Room Admin Backup Reset Flow
    const room = await api(srv.baseUrl, '/api/teams', {
      method: 'POST',
      token: admin.token,
      body: {
        name: 'Reset Test Room',
        deadline: '2027-05-01',
        max_members: 3,
        max_guides: 1,
        admin_role: 'member',
      },
    });
    assert.equal(room.status, 201);
    const teamId = room.data.team.id as number;
    const memberInvite = room.data.inviteLinks.find((l: any) => l.role_type === 'member');

    await api(srv.baseUrl, `/api/invites/member/${memberInvite.token}/redeem`, {
      method: 'POST',
      token: newLogin.data.token,
    });

    const teamInfo = await api(srv.baseUrl, `/api/teams/${teamId}`, { token: admin.token });
    const targetRoster = teamInfo.data.roster.find((r: any) => r.user_id === member.user.id);
    assert.ok(targetRoster);

    // Non-admin member cannot generate reset link
    const memberForbidden = await api(
      srv.baseUrl,
      `/api/teams/${teamId}/members/${targetRoster.id}/reset-link`,
      { method: 'POST', token: newLogin.data.token }
    );
    assert.equal(memberForbidden.status, 403);

    // Room Admin generates 15-minute one-time reset link for member
    const adminReset = await api(
      srv.baseUrl,
      `/api/teams/${teamId}/members/${targetRoster.id}/reset-link`,
      { method: 'POST', token: admin.token }
    );
    assert.equal(adminReset.status, 200);
    assert.ok(String(adminReset.data.resetUrl).includes('/reset-password/'));
    const adminToken = String(adminReset.data.resetUrl).split('/reset-password/')[1];

    const applyAdminReset = await api(srv.baseUrl, `/api/auth/reset-password/${adminToken}`, {
      method: 'POST',
      body: { password: 'adminassisted789' },
    });
    assert.equal(applyAdminReset.status, 200);

    const finalLogin = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'member@uni.edu', password: 'adminassisted789' },
    });
    assert.equal(finalLogin.status, 200);
  } finally {
    await srv.close();
  }
});

test('Complete Workspace Data Export & Re-Upload Sync', async () => {
  const srv = await startTestServer();
  try {
    const owner = await signupUser(srv.baseUrl, 'Owner', 'owner@uni.edu');
    const guide = await signupUser(srv.baseUrl, 'Guide', 'guide@uni.edu');

    const room = await api(srv.baseUrl, '/api/teams', {
      method: 'POST',
      token: owner.token,
      body: {
        name: 'Exportable Room',
        description: 'Initial description',
        deadline: '2027-06-01',
        max_members: 2,
        max_guides: 1,
        admin_role: 'member',
      },
    });
    assert.equal(room.status, 201);
    const teamId = room.data.team.id as number;
    const guideInvite = room.data.inviteLinks.find((l: any) => l.role_type === 'guide');
    await api(srv.baseUrl, `/api/invites/guide/${guideInvite.token}/redeem`, {
      method: 'POST',
      token: guide.token,
    });

    const ms = await api(srv.baseUrl, `/api/teams/${teamId}/milestones`, {
      method: 'POST',
      token: owner.token,
      body: {
        title: 'Phase 1',
        status: 'In Progress',
        planned_start: '2026-12-01',
        planned_end: '2026-12-30',
      },
    });
    const task = await api(srv.baseUrl, `/api/teams/${teamId}/tasks`, {
      method: 'POST',
      token: owner.token,
      body: {
        milestone_id: ms.data.milestone.id,
        title: 'Initial Task',
        status: 'Pending',
      },
    });
    assert.equal(task.status, 201);

    const resource = await api(srv.baseUrl, `/api/teams/${teamId}/research`, {
      method: 'POST',
      token: owner.token,
      body: {
        resource_type: 'Website / Article',
        title: 'Docs Article',
        url: 'https://example.com/docs',
        description: 'Reference documentation',
        status: 'Need to Read',
      },
    });
    assert.equal(resource.status, 201);

    // 1. Export complete data
    const exportRes = await api(srv.baseUrl, `/api/teams/${teamId}/export`, {
      token: owner.token,
    });
    assert.equal(exportRes.status, 200);
    assert.equal(exportRes.data.schema_version, '1.0');
    assert.equal(exportRes.data.milestones.length, 1);
    assert.equal(exportRes.data.tasks.length, 1);
    assert.equal(exportRes.data.research_resources.length, 1);

    // 2. Non-admin guide cannot import updates
    const guideImportBlocked = await api(srv.baseUrl, `/api/teams/${teamId}/import`, {
      method: 'POST',
      token: guide.token,
      body: exportRes.data,
    });
    assert.equal(guideImportBlocked.status, 403);

    // 3. Modify existing records + add a new task & resource in the exported JSON and upload back
    const modifiedDoc = structuredClone(exportRes.data);
    modifiedDoc.team.description = 'Updated via re-import';
    modifiedDoc.milestones[0].status = 'Completed';
    modifiedDoc.tasks[0].title = 'Initial Task (Updated)';
    modifiedDoc.tasks[0].status = 'Completed';
    modifiedDoc.tasks.push({
      milestone_id: modifiedDoc.milestones[0].id,
      title: 'Added via Upload',
      status: 'In Progress',
    });
    modifiedDoc.research_resources[0].status = 'Reviewed';
    modifiedDoc.research_resources[0].research_gap = 'Identified gap during offline edit';
    modifiedDoc.research_resources.push({
      resource_type: 'YouTube / Video',
      title: 'Uploaded Lecture',
      url: 'https://youtube.com/watch?v=uploaded',
      description: 'Added in exported JSON',
      status: 'Need to Read',
    });

    const importRes = await api(srv.baseUrl, `/api/teams/${teamId}/import`, {
      method: 'POST',
      token: owner.token,
      body: modifiedDoc,
    });
    assert.equal(importRes.status, 200);
    assert.equal(importRes.data.summary.milestonesUpdated, 1);
    assert.equal(importRes.data.summary.tasksUpdated, 1);
    assert.equal(importRes.data.summary.tasksAdded, 1);
    assert.equal(importRes.data.summary.resourcesUpdated, 1);
    assert.equal(importRes.data.summary.resourcesAdded, 1);

    // Verify updated state in API
    const updatedTasks = await api(srv.baseUrl, `/api/teams/${teamId}/tasks`, {
      token: owner.token,
    });
    assert.equal(updatedTasks.data.tasks.length, 2);
    assert.ok(updatedTasks.data.tasks.some((t: any) => t.title === 'Initial Task (Updated)'));
    assert.ok(updatedTasks.data.tasks.some((t: any) => t.title === 'Added via Upload'));

    const updatedRes = await api(srv.baseUrl, `/api/teams/${teamId}/research`, {
      token: owner.token,
    });
    assert.equal(updatedRes.data.resources.length, 2);
    assert.ok(
      updatedRes.data.resources.some(
        (r: any) =>
          r.title === 'Docs Article' &&
          r.status === 'Reviewed' &&
          r.research_gap === 'Identified gap during offline edit'
      )
    );
  } finally {
    await srv.close();
  }
});

test('Previous Work Document Extraction (.xlsx/.txt) & Voice Assistant Creation', async () => {
  const srv = await startTestServer();
  try {
    const alice = await signupUser(srv.baseUrl, 'Alice Member', 'alice@uni.edu');
    const guide = await signupUser(srv.baseUrl, 'Guide Mentor', 'guide2@uni.edu');

    const room = await api(srv.baseUrl, '/api/teams', {
      method: 'POST',
      token: alice.token,
      body: {
        name: 'AI Assistant Room',
        deadline: '2027-07-01',
        max_members: 2,
        max_guides: 1,
        admin_role: 'member',
      },
    });
    assert.equal(room.status, 201);
    const teamId = room.data.team.id as number;
    const guideLink = room.data.inviteLinks.find((l: any) => l.role_type === 'guide');
    await api(srv.baseUrl, `/api/invites/guide/${guideLink.token}/redeem`, {
      method: 'POST',
      token: guide.token,
    });

    // 1. Build an .xlsx workbook with Tasks + Research sheets
    const wb = new ExcelJS.Workbook();
    const taskSheet = wb.addWorksheet('Tasks');
    taskSheet.addRow(['Task', 'Status', 'Assignee', 'Due Date']);
    taskSheet.addRow(['Clean training dataset', 'In Progress', 'Alice', '2027-01-15']);
    taskSheet.addRow(['Prepare final slides', 'Pending', '', '2027-02-01']);

    const resSheet = wb.addWorksheet('Research');
    resSheet.addRow(['Title', 'URL', 'Authors', 'Year', 'Status']);
    resSheet.addRow([
      'LoRA: Low-Rank Adaptation',
      'https://arxiv.org/abs/2106.09685',
      'Edward Hu',
      2021,
      'Need to Read',
    ]);

    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([xlsxBuf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'previous_work.xlsx'
    );

    const extractRes = await fetch(`${srv.baseUrl}/api/teams/${teamId}/extract-document`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: formData,
    });
    assert.equal(extractRes.status, 200);
    const extractJson = (await extractRes.json()) as Record<string, any>;
    assert.equal(extractJson.extracted.tasks.length, 2);
    assert.equal(extractJson.extracted.tasks[0].assignee_id, alice.user.id);
    assert.equal(extractJson.extracted.tasks[0].due_date, '2027-01-15');
    assert.equal(extractJson.extracted.research_resources.length, 1);
    assert.ok(extractJson.rawPreview.includes('Clean training dataset'));

    // Apply extracted spreadsheet items
    const applyDoc = await api(srv.baseUrl, `/api/teams/${teamId}/apply-extracted`, {
      method: 'POST',
      token: alice.token,
      body: { source: 'document', ...extractJson.extracted },
    });
    assert.equal(applyDoc.status, 201);
    assert.equal(applyDoc.data.created.tasksCreated, 2);
    assert.equal(applyDoc.data.created.resourcesCreated, 1);

    // 2. Voice Assistant Transcript Analysis & Creation
    const voiceRes = await api(srv.baseUrl, `/api/teams/${teamId}/analyze-voice`, {
      method: 'POST',
      token: alice.token,
      body: {
        transcript:
          'Create milestone Phase 2 Testing from tomorrow to Dec 30, and add task for Alice to benchmark latency due next Friday, and mark cluster setup as blocked waiting on GPU quota',
      },
    });
    assert.equal(voiceRes.status, 200);
    assert.equal(voiceRes.data.extracted.milestones.length, 1);
    assert.equal(voiceRes.data.extracted.tasks.length, 2);
    assert.equal(voiceRes.data.extracted.tasks[0].assignee_id, alice.user.id);
    assert.ok(voiceRes.data.extracted.tasks[0].due_date);
    assert.equal(voiceRes.data.extracted.tasks[1].status, 'Blocked');

    // Guide cannot apply tasks/milestones via apply-extracted (403 RBAC)
    const guideBlocked = await api(srv.baseUrl, `/api/teams/${teamId}/apply-extracted`, {
      method: 'POST',
      token: guide.token,
      body: { source: 'voice', ...voiceRes.data.extracted },
    });
    assert.equal(guideBlocked.status, 403);

    // Member applies voice-created milestones & tasks
    const applyVoice = await api(srv.baseUrl, `/api/teams/${teamId}/apply-extracted`, {
      method: 'POST',
      token: alice.token,
      body: { source: 'voice', ...voiceRes.data.extracted },
    });
    assert.equal(applyVoice.status, 201);
    assert.equal(applyVoice.data.created.milestonesCreated, 1);
    assert.equal(applyVoice.data.created.tasksCreated, 2);

    const allTasks = await api(srv.baseUrl, `/api/teams/${teamId}/tasks`, { token: alice.token });
    assert.equal(allTasks.data.tasks.length, 4);
  } finally {
    await srv.close();
  }
});
