import type { AppDatabase, QueryRunner } from './db.js';
import { generateInviteToken, hashPassword } from './auth.js';

function isoDaysOffset(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoDateTimeDaysOffset(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

export async function seedIfEmpty(db: AppDatabase): Promise<void> {
  const userCount = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  if (Number(userCount?.cnt ?? 0) > 0) return;

  const pwHash = hashPassword('password123');

  const insertUser = (runner: QueryRunner, name: string, email: string) =>
    runner.run('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', name, email, pwHash);

  const mentorId = (await insertUser(db, 'Dr. Elena Vance', 'mentor@university.edu')).lastInsertRowid;
  const aliceId = (await insertUser(db, 'Alice Chen', 'alice@university.edu')).lastInsertRowid;
  const marcusId = (await insertUser(db, 'Marcus Patel', 'marcus@university.edu')).lastInsertRowid;
  const priyaId = (await insertUser(db, 'Priya Nair', 'priya@university.edu')).lastInsertRowid;
  const liamId = (await insertUser(db, "Liam O'Connor", 'liam@university.edu')).lastInsertRowid;
  const saraId = (await insertUser(db, 'Sara Kim', 'sara@university.edu')).lastInsertRowid;

  const insertTeam = (
    name: string,
    description: string,
    deadline: string,
    maxMembers: number,
    maxGuides: number,
    createdBy: number,
    createdAt: string
  ) =>
    db.run(
      `INSERT INTO teams (name, description, deadline, max_members, max_guides, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      name,
      description,
      deadline,
      maxMembers,
      maxGuides,
      createdBy,
      createdAt
    );

  const insertMember = (
    teamId: number,
    userId: number,
    role: string,
    isAdmin: number,
    joinedAt: string
  ) =>
    db.run(
      `INSERT INTO team_memberships (team_id, user_id, role, is_room_admin, joined_at)
       VALUES (?, ?, ?, ?, ?)`,
      teamId,
      userId,
      role,
      isAdmin,
      joinedAt
    );

  const insertInvite = (teamId: number, roleType: string, token: string) =>
    db.run(
      `INSERT INTO invite_links (team_id, role_type, token, is_active) VALUES (?, ?, ?, 1)`,
      teamId,
      roleType,
      token
    );

  const insertMilestone = (
    teamId: number,
    title: string,
    description: string,
    status: string,
    plannedStart: string,
    plannedEnd: string,
    actualEnd: string | null,
    approvalStatus: string,
    createdBy: number
  ) =>
    db.run(
      `INSERT INTO milestones (team_id, title, description, status, planned_start, planned_end, actual_end, approval_status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      teamId,
      title,
      description,
      status,
      plannedStart,
      plannedEnd,
      actualEnd,
      approvalStatus,
      createdBy
    );

  const insertTask = (
    teamId: number,
    milestoneId: number | null,
    title: string,
    description: string,
    status: string,
    blockerReason: string,
    dependencyUrl: string,
    assigneeId: number | null,
    dueDate: string | null,
    attachmentLinks: string,
    completedAt: string | null,
    createdBy: number,
    createdAt: string
  ) =>
    db.run(
      `INSERT INTO tasks (team_id, milestone_id, title, description, status, blocker_reason, dependency_url, assignee_id, due_date, attachment_links, completed_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      teamId,
      milestoneId,
      title,
      description,
      status,
      blockerReason,
      dependencyUrl,
      assigneeId,
      dueDate,
      attachmentLinks,
      completedAt,
      createdBy,
      createdAt
    );

  const insertResearch = (
    teamId: number,
    title: string,
    url: string,
    description: string,
    authors: string,
    yearPublished: number | null,
    researchGap: string,
    methodology: string,
    dataset: string,
    results: string,
    limitations: string,
    relevance: string,
    tags: string,
    status: string,
    notes: string,
    addedBy: number | null,
    reviewedBy: number | null,
    createdAt: string,
    updatedAt: string
  ) =>
    db.run(
      `INSERT INTO research_resources (team_id, title, url, description, authors, year_published, research_gap, methodology, dataset, results, limitations, relevance, tags, status, notes, added_by, reviewed_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      teamId,
      title,
      url,
      description,
      authors,
      yearPublished,
      researchGap,
      methodology,
      dataset,
      results,
      limitations,
      relevance,
      tags,
      status,
      notes,
      addedBy,
      reviewedBy,
      createdAt,
      updatedAt
    );

  const insertCheckin = (
    teamId: number,
    userId: number,
    weekLabel: string,
    completedText: string,
    nextUpText: string,
    blockersText: string,
    createdAt: string
  ) =>
    db.run(
      `INSERT INTO weekly_checkins (team_id, user_id, week_label, completed_text, next_up_text, blockers_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      teamId,
      userId,
      weekLabel,
      completedText,
      nextUpText,
      blockersText,
      createdAt
    );

  const insertMoM = (
    teamId: number,
    meetingDate: string,
    attendees: string,
    summary: string,
    suggestionsJson: string,
    createdBy: number,
    createdAt: string
  ) =>
    db.run(
      `INSERT INTO meeting_minutes (team_id, meeting_date, attendees, summary, suggestions_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      teamId,
      meetingDate,
      attendees,
      summary,
      suggestionsJson,
      createdBy,
      createdAt
    );

  const insertReview = (
    teamId: number,
    targetType: string,
    targetId: number,
    decision: string,
    comment: string,
    createdBy: number,
    createdAt: string
  ) =>
    db.run(
      `INSERT INTO mentor_reviews (team_id, target_type, target_id, decision, comment, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      teamId,
      targetType,
      targetId,
      decision,
      comment,
      createdBy,
      createdAt
    );

  const insertActivity = (
    teamId: number,
    userId: number | null,
    actionType: string,
    summary: string,
    entityType: string,
    entityId: number,
    createdAt: string
  ) =>
    db.run(
      `INSERT INTO activity_logs (team_id, user_id, action_type, summary, entity_type, entity_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      teamId,
      userId,
      actionType,
      summary,
      entityType,
      entityId,
      createdAt
    );

  // TEAM 1: Adaptive RAG Retrieval Benchmark
  const team1Id = (
    await insertTeam(
      'Adaptive RAG Benchmark',
      'Evaluating dynamic chunk sizing and citation faithfulness across domain-specific scientific corpora.',
      isoDaysOffset(24),
      4,
      2,
      aliceId,
      isoDateTimeDaysOffset(-35)
    )
  ).lastInsertRowid;
  await insertMember(team1Id, aliceId, 'member', 1, isoDateTimeDaysOffset(-35));
  await insertMember(team1Id, marcusId, 'member', 0, isoDateTimeDaysOffset(-34));
  await insertMember(team1Id, priyaId, 'member', 0, isoDateTimeDaysOffset(-33));
  await insertMember(team1Id, mentorId, 'guide', 0, isoDateTimeDaysOffset(-33));
  await insertInvite(team1Id, 'member', generateInviteToken());
  await insertInvite(team1Id, 'guide', generateInviteToken());

  const t1m1 = (
    await insertMilestone(
      team1Id,
      'Phase 1: Literature Review & Baseline',
      'Survey dense/sparse hybrid retrievers and establish fixed-chunk baseline.',
      'Completed',
      isoDaysOffset(-32),
      isoDaysOffset(-18),
      isoDaysOffset(-17),
      'Approved',
      aliceId
    )
  ).lastInsertRowid;
  const t1m2 = (
    await insertMilestone(
      team1Id,
      'Phase 2: Dynamic Chunking Pipeline',
      'Implement semantic boundary splitter and index QASPER / PubMedQA subsets.',
      'In Progress',
      isoDaysOffset(-16),
      isoDaysOffset(4),
      null,
      'Pending Review',
      aliceId
    )
  ).lastInsertRowid;
  const t1m3 = (
    await insertMilestone(
      team1Id,
      'Phase 3: Faithfulness Evaluation & Paper',
      'Run human + NLI faithfulness scoring and compile final IEEE report.',
      'Pending',
      isoDaysOffset(5),
      isoDaysOffset(22),
      null,
      'Pending Review',
      aliceId
    )
  ).lastInsertRowid;

  await insertTask(
    team1Id, t1m1, 'Compile 12-paper RAG faithfulness corpus',
    'Curate benchmark datasets and evaluation metrics from ACL/EMNLP 2023-2025.',
    'Completed', '', '', aliceId, isoDaysOffset(-22),
    JSON.stringify([{ label: 'Corpus Sheet', url: 'https://docs.google.com/spreadsheets/d/demo-corpus' }]),
    isoDateTimeDaysOffset(-23), aliceId, isoDateTimeDaysOffset(-32)
  );
  await insertTask(
    team1Id, t1m1, 'Implement BM25 + BGE-large baseline',
    'Reproduce baseline recall@10 on QASPER dev split.',
    'Completed', '', '', marcusId, isoDaysOffset(-19),
    JSON.stringify([{ label: 'GitHub PR #14', url: 'https://github.com/demo/rag-bench/pull/14' }]),
    isoDateTimeDaysOffset(-18), marcusId, isoDateTimeDaysOffset(-30)
  );
  await insertTask(
    team1Id, t1m2, 'Semantic paragraph boundary detector',
    'Embed sentence windows and split on cosine valley thresholds.',
    'Completed', '', '', priyaId, isoDaysOffset(-8),
    JSON.stringify([{ label: 'Splitter Module', url: 'https://github.com/demo/rag-bench/blob/main/splitter.py' }]),
    isoDateTimeDaysOffset(-9), priyaId, isoDateTimeDaysOffset(-20)
  );
  await insertTask(
    team1Id, t1m2, 'Calibrate vector index batch ingestion',
    'Optimize Qdrant upsert batch sizes for 250k passages.',
    'In Review', '', '', marcusId, isoDaysOffset(2),
    JSON.stringify([{ label: 'Benchmark Notebook', url: 'https://github.com/demo/rag-bench/blob/main/bench.ipynb' }]),
    null, marcusId, isoDateTimeDaysOffset(-14)
  );
  await insertTask(
    team1Id, t1m2, 'Run PubMedQA zero-shot ablation',
    'Compare fixed 512-token vs adaptive chunks.',
    'Blocked', 'Waiting on GPU cluster quota approval for 70B judge model', 'https://cluster.university.edu/tickets/402',
    aliceId, isoDaysOffset(-2), '[]', null, aliceId, isoDateTimeDaysOffset(-12)
  );
  await insertTask(
    team1Id, t1m3, 'Draft methodology & architecture diagram',
    'Prepare publication-grade figures for final thesis report.',
    'In Progress', '', '', priyaId, isoDaysOffset(10), '[]', null, priyaId, isoDateTimeDaysOffset(-6)
  );

  await insertResearch(
    team1Id,
    'Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection',
    'https://arxiv.org/abs/2310.11511',
    'Trains a single LM to adaptively retrieve passages on-demand and emit reflection tokens to verify support and utility.',
    'Akari Asai, Zeqiu Wu, Yizhong Wang, Avirup Sil, Hannaneh Hajishirzi',
    2024,
    'Does not adapt chunk granularity dynamically based on document discourse structure.',
    'Fine-tuned LLaMA-2 with special critique/retrieval tokens generated via GPT-4 distillation.',
    'PubMedQA, ARC-Challenge, PopQA, Biography',
    '+6.4% FactScore over standard RAG on long-form bio generation.',
    'Requires specialized fine-tuning and increases inference latency on multi-hop queries.',
    'High',
    JSON.stringify(['adaptive-rag', 'faithfulness', 'critique']),
    'Reviewed',
    'Our adaptive splitter complements Self-RAG by improving retrieved context coherence before generation.',
    aliceId,
    priyaId,
    isoDateTimeDaysOffset(-26),
    isoDateTimeDaysOffset(-20)
  );

  await insertResearch(
    team1Id,
    'RAPTOR: Recursive Abstractive Processing for Tree-Organized Retrieval',
    'https://arxiv.org/abs/2401.18059',
    'Builds a hierarchical summary tree by recursively clustering and summarizing text chunks for multi-scale retrieval.',
    'Parth Sarthi, Salman Abdullah, Aditi Tuli, Shubh Khanna, Anna Goldie, Christopher D. Manning',
    2024,
    'High preprocessing summarization cost makes frequent corpus updates expensive.',
    'GMM clustering over UMAP-reduced embeddings followed by LLM abstractive summarization.',
    'NarrativeQA, QASPER, QuALITY',
    '+20% absolute accuracy improvement on QuALITY long-document QA.',
    'Offline tree rebuild overhead is high when documents change daily.',
    'High',
    JSON.stringify(['hierarchical-retrieval', 'qasper', 'chunking']),
    'Reading',
    'Useful baseline comparison for our dynamic boundary approach on QASPER.',
    marcusId,
    null,
    isoDateTimeDaysOffset(-15),
    isoDateTimeDaysOffset(-10)
  );

  await insertResearch(
    team1Id,
    'ARES: An Automated Evaluation Framework for Retrieval-Augmented Generation Systems',
    'https://arxiv.org/abs/2311.09476',
    'Uses lightweight LLM judges calibrated with Prediction-Powered Inference (PPI) to score context relevance and faithfulness.',
    'Jon Saad-Falcon, Omar Khattab, Christopher Potts, Matei Zaharia',
    2024,
    'Assumes access to small human-annotated calibration sets per target domain.',
    'Synthetic negative generation + DeBERTa judges + PPI confidence intervals.',
    'KILT, SuperGLUE, NQ',
    'Tighter confidence intervals than RAGAS with 300 annotated examples.',
    'Sensitive to domain shift when synthetic negatives differ from real distractor passages.',
    'Medium',
    JSON.stringify(['evaluation', 'faithfulness', 'ppi']),
    'Need to Read',
    'Consider adopting PPI calibration in Phase 3 evaluation.',
    priyaId,
    null,
    isoDateTimeDaysOffset(-7),
    isoDateTimeDaysOffset(-7)
  );

  await insertCheckin(
    team1Id, aliceId, 'Week 5',
    'Finalized QASPER subset formatting and verified citation parser.',
    'Resolve GPU quota ticket and kick off PubMedQA ablation.',
    'GPU cluster queue delayed 48h.',
    isoDateTimeDaysOffset(-4)
  );
  await insertCheckin(
    team1Id, marcusId, 'Week 5',
    'Completed BM25+BGE baseline and benchmarked Qdrant batching.',
    'Address code review comments on PR #14.',
    '',
    isoDateTimeDaysOffset(-3)
  );

  await insertReview(
    team1Id, 'milestone', t1m1, 'Approved',
    'Strong baseline reproducibility and crisp gap analysis across the 12 surveyed papers.',
    mentorId, isoDateTimeDaysOffset(-16)
  );

  await insertMoM(
    team1Id,
    isoDaysOffset(-5),
    'Dr. Elena Vance, Alice Chen, Marcus Patel, Priya Nair',
    'Reviewed semantic splitter precision on QASPER and discussed GPU fallback plan using quantized 8B judge models.',
    JSON.stringify([
      {
        id: 'sug-1',
        text: 'Benchmark 8B quantized NLI judge on 200 validation samples as fallback',
        assignee_id: aliceId,
        due_date: isoDaysOffset(3),
        milestone_id: t1m2,
        converted_task_id: null,
      },
      {
        id: 'sug-2',
        text: 'Add latency-per-query column to the Phase 2 comparison table',
        assignee_id: marcusId,
        due_date: isoDaysOffset(6),
        milestone_id: t1m2,
        converted_task_id: null,
      },
    ]),
    mentorId,
    isoDateTimeDaysOffset(-5)
  );

  await insertActivity(team1Id, aliceId, 'room_created', 'Alice Chen created workspace "Adaptive RAG Benchmark"', 'team', team1Id, isoDateTimeDaysOffset(-35));
  await insertActivity(team1Id, marcusId, 'task_completed', 'Marcus Patel completed task "Implement BM25 + BGE-large baseline"', 'task', 2, isoDateTimeDaysOffset(-18));
  await insertActivity(team1Id, mentorId, 'mentor_review', 'Dr. Elena Vance approved milestone "Phase 1: Literature Review & Baseline"', 'milestone', t1m1, isoDateTimeDaysOffset(-16));
  await insertActivity(team1Id, priyaId, 'task_completed', 'Priya Nair completed task "Semantic paragraph boundary detector"', 'task', 3, isoDateTimeDaysOffset(-9));
  await insertActivity(team1Id, mentorId, 'mom_logged', 'Dr. Elena Vance recorded Meeting Minutes', 'meeting_minutes', 1, isoDateTimeDaysOffset(-5));
  await insertActivity(team1Id, aliceId, 'checkin_logged', 'Alice Chen logged weekly check-in (Week 5)', 'weekly_checkin', 1, isoDateTimeDaysOffset(-4));

  // TEAM 2: Edge ECG Arrhythmia Classifier
  const team2Id = (
    await insertTeam(
      'Edge ECG Arrhythmia Classifier',
      'Quantized 1D-CNN and wearable DSP pipeline for real-time atrial fibrillation detection.',
      isoDaysOffset(14),
      3,
      1,
      liamId,
      isoDateTimeDaysOffset(-28)
    )
  ).lastInsertRowid;
  await insertMember(team2Id, liamId, 'member', 1, isoDateTimeDaysOffset(-28));
  await insertMember(team2Id, saraId, 'member', 0, isoDateTimeDaysOffset(-27));
  await insertMember(team2Id, mentorId, 'guide', 0, isoDateTimeDaysOffset(-27));
  await insertInvite(team2Id, 'member', generateInviteToken());
  await insertInvite(team2Id, 'guide', generateInviteToken());

  const t2m1 = (
    await insertMilestone(
      team2Id,
      'Phase 1: MIT-BIH Signal Preprocessing',
      'Bandpass filtering, R-peak segmentation, and patient-wise train/test split.',
      'Completed',
      isoDaysOffset(-26),
      isoDaysOffset(-12),
      isoDaysOffset(-10),
      'Approved',
      liamId
    )
  ).lastInsertRowid;
  const t2m2 = (
    await insertMilestone(
      team2Id,
      'Phase 2: INT8 Quantization & Firmware',
      'Deploy TFLite Micro model onto Cortex-M4 MCU and profile SRAM footprint.',
      'In Progress',
      isoDaysOffset(-11),
      isoDaysOffset(3),
      null,
      'Needs Revision',
      liamId
    )
  ).lastInsertRowid;

  await insertTask(
    team2Id, t2m1, 'Patient-disjoint MIT-BIH split script',
    'Ensure zero patient leakage between train and validation folds.',
    'Completed', '', '', liamId, isoDaysOffset(-15), '[]',
    isoDateTimeDaysOffset(-14), liamId, isoDateTimeDaysOffset(-25)
  );
  await insertTask(
    team2Id, t2m2, 'Post-training INT8 quantization calibration',
    'Run representative dataset calibration and check F1 drop.',
    'In Progress', '', '', saraId, isoDaysOffset(-3), '[]', null, saraId, isoDateTimeDaysOffset(-12)
  );
  await insertTask(
    team2Id, t2m2, 'Measure Cortex-M4 inference latency & power',
    'Capture cycle counts using DWT timer on STM32 board.',
    'Pending', '', '', liamId, isoDaysOffset(-1), '[]', null, liamId, isoDateTimeDaysOffset(-10)
  );
  await insertTask(
    team2Id, t2m2, 'Resolve CMSIS-NN tensor arena overflow',
    'Reduce peak activation memory below 48 KB.',
    'Blocked', 'Conv1D scratch buffer exceeds static SRAM allocation', '', saraId, isoDaysOffset(2), '[]', null, saraId, isoDateTimeDaysOffset(-6)
  );

  await insertResearch(
    team2Id,
    'TinyML for Wearable ECG Classification on Ultra-Low-Power Microcontrollers',
    'https://ieeexplore.ieee.org/document/9876543',
    'Demonstrates depthwise separable 1D convolutions quantized to 8-bit integers for wearable arrhythmia screening.',
    'H. Zhao, M. Rossi, K. Tanaka',
    2023,
    'Evaluated only on clean clinical leads without motion-artifact stress testing.',
    'Depthwise separable 1D-CNN + CMSIS-NN INT8 kernels.',
    'MIT-BIH Arrhythmia',
    '97.2% F1 score at 18 ms inference latency on Cortex-M4.',
    'Sensitivity degrades under baseline wander noise.',
    'High',
    JSON.stringify(['tinyml', 'ecg', 'quantization']),
    'Reviewed',
    'Directly informs our CMSIS-NN kernel configuration.',
    saraId, liamId, isoDateTimeDaysOffset(-20), isoDateTimeDaysOffset(-14)
  );

  await insertReview(
    team2Id, 'milestone', t2m2, 'Needs Revision',
    'Please verify patient-disjoint F1 on the INT8 quantized weights before locking firmware.',
    mentorId, isoDateTimeDaysOffset(-2)
  );

  await insertActivity(team2Id, liamId, 'room_created', 'Liam O\'Connor created workspace "Edge ECG Arrhythmia Classifier"', 'team', team2Id, isoDateTimeDaysOffset(-28));
  await insertActivity(team2Id, mentorId, 'mentor_review', 'Dr. Elena Vance requested revision on "Phase 2: INT8 Quantization & Firmware"', 'milestone', t2m2, isoDateTimeDaysOffset(-2));

  // TEAM 3: Urban Microclimate Sensor Mesh
  const team3Id = (
    await insertTeam(
      'Urban Microclimate Sensor Mesh',
      'LoRaWAN distributed temperature/humidity anomaly detection across campus green corridors.',
      isoDaysOffset(30),
      3,
      1,
      mentorId,
      isoDateTimeDaysOffset(-22)
    )
  ).lastInsertRowid;
  await insertMember(team3Id, mentorId, 'guide', 1, isoDateTimeDaysOffset(-22));
  await insertMember(team3Id, aliceId, 'member', 0, isoDateTimeDaysOffset(-21));
  await insertMember(team3Id, saraId, 'member', 0, isoDateTimeDaysOffset(-20));
  await insertInvite(team3Id, 'member', generateInviteToken());
  await insertInvite(team3Id, 'guide', generateInviteToken());

  const t3m1 = (
    await insertMilestone(
      team3Id,
      'Phase 1: LoRa Node Calibration',
      'Calibrate BME280 sensors against reference weather station.',
      'Completed',
      isoDaysOffset(-20),
      isoDaysOffset(-8),
      isoDaysOffset(-9),
      'Approved',
      aliceId
    )
  ).lastInsertRowid;
  const t3m2 = (
    await insertMilestone(
      team3Id,
      'Phase 2: Spatial Interpolation Dashboard',
      'Implement Kriging heat-island interpolation over live telemetry.',
      'Completed',
      isoDaysOffset(-7),
      isoDaysOffset(5),
      isoDaysOffset(-1),
      'Pending Review',
      saraId
    )
  ).lastInsertRowid;

  await insertTask(
    team3Id, t3m1, 'Deploy 8 solar LoRaWAN nodes',
    'Mount enclosures across quad and botanical courtyard.',
    'Completed', '', '', aliceId, isoDaysOffset(-12), '[]',
    isoDateTimeDaysOffset(-13), aliceId, isoDateTimeDaysOffset(-20)
  );
  await insertTask(
    team3Id, t3m2, 'Build Kriging variogram fitter',
    'Fit spherical variogram on 15-minute rolling windows.',
    'Completed', '', '', saraId, isoDaysOffset(-2), '[]',
    isoDateTimeDaysOffset(-2), saraId, isoDateTimeDaysOffset(-10)
  );
  await insertTask(
    team3Id, t3m2, 'Verify battery telemetry alert threshold',
    'Trigger maintenance alert below 3.45V LiFePO4.',
    'In Review', '', '', aliceId, isoDaysOffset(6), '[]', null, aliceId, isoDateTimeDaysOffset(-5)
  );

  await insertActivity(team3Id, saraId, 'task_completed', 'Sara Kim completed task "Build Kriging variogram fitter"', 'task', 12, isoDateTimeDaysOffset(-2));
}
