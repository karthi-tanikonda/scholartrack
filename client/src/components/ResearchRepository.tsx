import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  LayoutGrid,
  MessageSquarePlus,
  Pencil,
  Plus,
  Quote,
  Search,
  Table2,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  MemberRole,
  MentorReview,
  ReadingStatus,
  RelevanceLevel,
  ResearchResource,
  ResourceType,
  RosterMember,
  User,
} from '../types';
import { formatCitation } from '../utils/citations';
import { ReadingStatusBadge, RelevanceBadge } from './Badge';
import { CustomSelect } from './CustomSelect';

const READING_STATUSES: ReadingStatus[] = ['Unselected', 'Need to Read', 'Reading', 'Reviewed'];
const RELEVANCE_LEVELS: RelevanceLevel[] = ['High', 'Medium', 'Low'];
const RESOURCE_TYPES: ResourceType[] = [
  'Research Paper',
  'YouTube / Video',
  'Website / Article',
  'Dataset / Code',
  'Book / Docs',
  'Other',
];

function ResourceTypeIcon({ type }: { type: ResourceType }) {
  switch (type) {
    case 'YouTube / Video':
      return <Video className="w-3.5 h-3.5 text-[#94483E]" />;
    case 'Website / Article':
      return <Globe className="w-3.5 h-3.5 text-[#4A7BA7]" />;
    case 'Dataset / Code':
      return <Code2 className="w-3.5 h-3.5 text-[#3F6857]" />;
    case 'Book / Docs':
      return <BookOpen className="w-3.5 h-3.5 text-[#8B6229]" />;
    default:
      return <FileText className="w-3.5 h-3.5 text-[#4A7BA7]" />;
  }
}

interface ResearchRepositoryProps {
  teamId: number;
  myRole: MemberRole;
  currentUser: User;
  resources: ResearchResource[];
  reviews: MentorReview[];
  roster: RosterMember[];
  onRefresh: () => void;
}

export function ResearchRepository({
  teamId,
  myRole,
  currentUser,
  resources,
  reviews,
  roster,
  onRefresh,
}: ResearchRepositoryProps) {
  const canEdit = true;
  const canCommentAsGuide = myRole === 'guide';

  const [viewMode, setViewMode] = useState<'cards' | 'matrix'>('cards');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | ResourceType>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ReadingStatus>('All');
  const [relevanceFilter, setRelevanceFilter] = useState<'All' | RelevanceLevel>('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [reviewerFilter, setReviewerFilter] = useState('All');
  const [authorFilter, setAuthorFilter] = useState('');
  const [error, setError] = useState('');

  // Form Modal
  const [modal, setModal] = useState<{ open: boolean; editing: ResearchResource | null }>({
    open: false,
    editing: null,
  });
  const [showOptional, setShowOptional] = useState(false);

  const [resourceType, setResourceType] = useState<ResourceType>('Research Paper');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [authors, setAuthors] = useState('');
  const [yearPublished, setYearPublished] = useState<string>(String(new Date().getFullYear()));
  const [researchGap, setResearchGap] = useState('');
  const [status, setStatus] = useState<ReadingStatus>('Need to Read');
  const [reviewedBy, setReviewedBy] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [methodology, setMethodology] = useState('');
  const [dataset, setDataset] = useState('');
  const [results, setResults] = useState('');
  const [limitations, setLimitations] = useState('');
  const [relevance, setRelevance] = useState<RelevanceLevel>('Medium');
  const [tagsInput, setTagsInput] = useState('');

  // Mark-as-Reviewed Modal (triggered when quick-changing status to Reviewed)
  const [reviewCaptureModal, setReviewCaptureModal] = useState<ResearchResource | null>(null);
  const [captureGap, setCaptureGap] = useState('');
  const [captureReviewer, setCaptureReviewer] = useState<string>(String(currentUser.id));

  // Citation modal
  const [citationPaper, setCitationPaper] = useState<ResearchResource | null>(null);
  const [citationStyle, setCitationStyle] = useState<'IEEE' | 'APA' | 'BibTeX'>('IEEE');
  const [copiedCitation, setCopiedCitation] = useState(false);

  // Mentor comment modal
  const [commentPaper, setCommentPaper] = useState<ResearchResource | null>(null);
  const [mentorComment, setMentorComment] = useState('');

  const teamMembers = useMemo(() => roster, [roster]);

  const yearsList = useMemo(() => {
    const set = new Set(
      resources.filter((r) => r.year_published !== null).map((r) => String(r.year_published))
    );
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [resources]);

  const reviewersList = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of resources) {
      if (r.reviewed_by && r.reviewed_by_name) {
        map.set(String(r.reviewed_by), r.reviewed_by_name);
      }
    }
    return Array.from(map.entries());
  }, [resources]);

  const filtered = useMemo(() => {
    return resources.filter((r) => {
      const rType = r.resource_type || 'Research Paper';
      if (typeFilter !== 'All' && rType !== typeFilter) return false;
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (relevanceFilter !== 'All' && r.relevance !== relevanceFilter) return false;
      if (yearFilter !== 'All' && String(r.year_published || '') !== yearFilter) return false;
      if (reviewerFilter !== 'All' && String(r.reviewed_by || '') !== reviewerFilter) return false;
      if (
        authorFilter.trim() &&
        !r.authors.toLowerCase().includes(authorFilter.trim().toLowerCase())
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${rType} ${r.title} ${r.authors} ${r.description} ${r.research_gap} ${r.methodology} ${r.notes} ${r.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    resources,
    typeFilter,
    statusFilter,
    relevanceFilter,
    yearFilter,
    reviewerFilter,
    authorFilter,
    search,
  ]);

  const openNewModal = () => {
    setResourceType('Research Paper');
    setTitle('');
    setUrl('');
    setDescription('');
    setAuthors('');
    setYearPublished(String(new Date().getFullYear()));
    setResearchGap('');
    setStatus('Need to Read');
    setReviewedBy(String(currentUser.id));
    setNotes('');
    setMethodology('');
    setDataset('');
    setResults('');
    setLimitations('');
    setRelevance('Medium');
    setTagsInput('');
    setShowOptional(false);
    setModal({ open: true, editing: null });
  };

  const openEditModal = (r: ResearchResource) => {
    setResourceType(r.resource_type || 'Research Paper');
    setTitle(r.title);
    setUrl(r.url);
    setDescription(r.description);
    setAuthors(r.authors || '');
    setYearPublished(r.year_published ? String(r.year_published) : '');
    setResearchGap(r.research_gap || '');
    setStatus(r.status);
    setReviewedBy(r.reviewed_by ? String(r.reviewed_by) : String(currentUser.id));
    setNotes(r.notes || '');
    setMethodology(r.methodology || '');
    setDataset(r.dataset || '');
    setResults(r.results || '');
    setLimitations(r.limitations || '');
    setRelevance(r.relevance);
    setTagsInput((r.tags || []).join(', '));
    setShowOptional(
      Boolean(r.methodology || r.dataset || r.results || r.limitations || (r.tags && r.tags.length))
    );
    setModal({ open: true, editing: r });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const isReviewed = status === 'Reviewed';
      const payload = {
        resource_type: resourceType,
        title,
        url,
        description,
        authors,
        year_published: yearPublished.trim() ? Number(yearPublished) : null,
        research_gap: isReviewed ? researchGap : '',
        status,
        reviewed_by: isReviewed ? (reviewedBy ? Number(reviewedBy) : currentUser.id) : null,
        notes,
        methodology,
        dataset,
        results,
        limitations,
        relevance,
        tags: tagsInput,
      };
      if (modal.editing) {
        await apiFetch(`/api/teams/${teamId}/research/${modal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/teams/${teamId}/research`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModal({ open: false, editing: null });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save resource.');
    }
  };

  const quickStatusChange = async (r: ResearchResource, nextStatus: ReadingStatus) => {
    setError('');
    if (nextStatus === 'Reviewed' && !r.research_gap?.trim()) {
      setCaptureGap('');
      setCaptureReviewer(String(r.reviewed_by || currentUser.id));
      setReviewCaptureModal(r);
      return;
    }

    try {
      await apiFetch(`/api/teams/${teamId}/research/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update reading status.');
    }
  };

  const submitReviewCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewCaptureModal) return;
    setError('');
    try {
      await apiFetch(`/api/teams/${teamId}/research/${reviewCaptureModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'Reviewed',
          research_gap: captureGap,
          reviewed_by: captureReviewer ? Number(captureReviewer) : currentUser.id,
        }),
      });
      setReviewCaptureModal(null);
      setCaptureGap('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark resource as Reviewed.');
    }
  };

  const handleDelete = async (id: number) => {
    setError('');
    try {
      await apiFetch(`/api/teams/${teamId}/research/${id}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete resource.');
    }
  };

  const handleCopyCitation = async () => {
    if (!citationPaper) return;
    const text = formatCitation(citationPaper, citationStyle);
    await navigator.clipboard.writeText(text);
    setCopiedCitation(true);
    setTimeout(() => setCopiedCitation(false), 1800);
  };

  const submitMentorComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentPaper) return;
    setError('');
    try {
      await apiFetch(`/api/teams/${teamId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          target_type: 'research',
          target_id: commentPaper.id,
          decision: 'Comment',
          comment: mentorComment,
        }),
      });
      setCommentPaper(null);
      setMentorComment('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to post comment.');
    }
  };

  const isPaper = resourceType === 'Research Paper';
  const creatorLabel =
    resourceType === 'YouTube / Video'
      ? 'Channel / Creator'
      : isPaper
      ? 'Author(s) *'
      : 'Creator / Source';

  const creatorPlaceholder =
    resourceType === 'YouTube / Video'
      ? 'e.g., 3Blue1Brown, Stanford Online'
      : isPaper
      ? 'Comma-separated author names'
      : 'e.g., Hugging Face, MDN, MIT Press';

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-xl">
          {error}
        </div>
      )}

      {/* Toolbar: View Toggle, Search & Filters */}
      <div className="glass-surface border border-[#E4DFD5] rounded-2xl p-5 shadow-[0_4px_20px_-6px_rgba(31,41,55,0.06)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex border border-[#E4DFD5] rounded-xl bg-[#FAF8F3] p-1 gap-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg ui-transition ${
                viewMode === 'cards'
                  ? 'bg-[#FFFFFF] text-[#1F2937] border border-[#E4DFD5] shadow-sm'
                  : 'text-[#5F6670] hover:text-[#1F2937]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" /> Card View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg ui-transition ${
                viewMode === 'matrix'
                  ? 'bg-[#FFFFFF] text-[#1F2937] border border-[#E4DFD5] shadow-sm'
                  : 'text-[#5F6670] hover:text-[#1F2937]'
              }`}
            >
              <Table2 className="w-4 h-4" /> Table / Matrix View
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {!canEdit && (
              <span className="text-xs px-3 py-1.5 bg-[#DCE8F5] text-[#2F5375] border border-[#BBD1E8] rounded-lg font-medium">
                Read-only repository view
              </span>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={openNewModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] shadow-sm ui-transition"
              >
                <Plus className="w-4 h-4" /> Add Resource
              </button>
            )}
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-3 pt-3 border-t border-[#E4DFD5]">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-[#5F6670] absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, gap, source, notes..."
              className="w-full pl-10 pr-3.5 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
            />
          </div>

          <CustomSelect
            value={typeFilter}
            onChange={(val) => setTypeFilter(val as 'All' | ResourceType)}
            options={[
              { value: 'All', label: 'All Types' },
              ...RESOURCE_TYPES.map((t) => ({ value: t, label: t })),
            ]}
            ariaLabel="Filter by resource type"
          />

          <CustomSelect
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as 'All' | ReadingStatus)}
            options={[
              { value: 'All', label: 'All Statuses' },
              ...READING_STATUSES.map((s) => ({ value: s, label: s })),
            ]}
            ariaLabel="Filter by reading status"
          />

          <CustomSelect
            value={relevanceFilter}
            onChange={(val) => setRelevanceFilter(val as 'All' | RelevanceLevel)}
            options={[
              { value: 'All', label: 'All Relevance' },
              ...RELEVANCE_LEVELS.map((rel) => ({ value: rel, label: `${rel} Relevance` })),
            ]}
            ariaLabel="Filter by relevance"
          />

          <CustomSelect
            value={yearFilter}
            onChange={setYearFilter}
            options={[
              { value: 'All', label: 'All Years' },
              ...yearsList.map((y) => ({ value: y, label: y })),
            ]}
            ariaLabel="Filter by year"
          />

          <CustomSelect
            value={reviewerFilter}
            onChange={setReviewerFilter}
            options={[
              { value: 'All', label: 'All Reviewers' },
              ...reviewersList.map(([id, name]) => ({ value: id, label: name })),
            ]}
            ariaLabel="Filter by reviewer"
          />

          <input
            type="text"
            value={authorFilter}
            onChange={(e) => setAuthorFilter(e.target.value)}
            placeholder="Filter by author..."
            className="w-full px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px] focus:outline-none focus:border-[#4A7BA7]"
          />
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="p-10 text-center glass-surface border border-[#E4DFD5] rounded-2xl text-sm text-[#5F6670]">
          No resources match your current filters.
        </div>
      ) : viewMode === 'cards' ? (
        /* Card View */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((paper) => {
            const paperReviews = reviews.filter((rev) => rev.target_id === paper.id);
            const rType = paper.resource_type || 'Research Paper';
            return (
              <div
                key={paper.id}
                className="glass-surface border border-[#E4DFD5] rounded-2xl p-6 flex flex-col justify-between space-y-4 hover:border-[#4A7BA7]/60 shadow-[0_4px_20px_-6px_rgba(31,41,55,0.06)] ui-transition"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 mb-2 text-xs font-medium bg-[#FAF8F3] border border-[#E4DFD5] rounded-md text-[#1F2937]">
                        <ResourceTypeIcon type={rType} />
                        <span>{rType}</span>
                      </div>
                      <div>
                        <a
                          href={paper.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-lg font-semibold text-[#1F2937] hover:text-[#4A7BA7] inline-flex items-start gap-1.5 ui-transition leading-snug"
                        >
                          <span>{paper.title}</span>
                          <ExternalLink className="w-4 h-4 shrink-0 mt-1 text-[#4A7BA7]" />
                        </a>
                      </div>
                      {(paper.authors || paper.year_published) && (
                        <div className="text-sm text-[#5F6670] mt-1">
                          {paper.authors || 'Unspecified Source'}
                          {paper.year_published ? (
                            <>
                              {' '}
                              · <span className="font-semibold">{paper.year_published}</span>
                            </>
                          ) : null}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setCitationPaper(paper);
                          setCitationStyle('IEEE');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FAF8F3] border border-[#E4DFD5] text-[#1F2937] hover:bg-[#DCE8F5] rounded-lg ui-transition"
                        title="Export citation"
                      >
                        <Quote className="w-3.5 h-3.5" /> Cite
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(paper)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1F2937] bg-[#FAF8F3] border border-[#E4DFD5] hover:border-[#4A7BA7] rounded-lg ui-transition cursor-pointer"
                            title="Edit resource"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(paper.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#94483E] bg-[#F9EDEB] border border-[#E4C7C2] hover:bg-[#F3DFDC] rounded-lg ui-transition cursor-pointer"
                            title="Delete resource"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <ReadingStatusBadge status={paper.status} />
                    <RelevanceBadge relevance={paper.relevance} />
                    {paper.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-1 text-xs bg-[#FAF8F3] border border-[#E4DFD5] text-[#5F6670] rounded-lg"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>

                  <p className="text-sm text-[#1F2937] leading-relaxed">{paper.description}</p>

                  {(paper.research_gap ||
                    paper.notes ||
                    paper.methodology ||
                    paper.dataset ||
                    paper.results ||
                    paper.limitations) && (
                    <div className="p-4 bg-[#FAF8F3]/85 border border-[#E4DFD5] rounded-xl space-y-2 text-sm">
                      {paper.research_gap && (
                        <div>
                          <span className="font-semibold text-[#1F2937]">
                            {rType === 'Research Paper' ? 'Research Gap: ' : 'Key Takeaway / Gap: '}
                          </span>
                          <span className="text-[#5F6670]">{paper.research_gap}</span>
                        </div>
                      )}
                      {paper.notes && (
                        <div>
                          <span className="font-semibold text-[#2F5375]">Team Notes: </span>
                          <span className="text-[#1F2937]">{paper.notes}</span>
                        </div>
                      )}
                      {(paper.methodology || paper.dataset || paper.results || paper.limitations) && (
                        <div className="pt-2 mt-2 border-t border-[#E4DFD5] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {paper.methodology && (
                            <div>
                              <span className="font-semibold text-[#1F2937]">Methodology: </span>
                              <span className="text-[#5F6670]">{paper.methodology}</span>
                            </div>
                          )}
                          {paper.dataset && (
                            <div>
                              <span className="font-semibold text-[#1F2937]">Dataset: </span>
                              <span className="text-[#5F6670]">{paper.dataset}</span>
                            </div>
                          )}
                          {paper.results && (
                            <div>
                              <span className="font-semibold text-[#1F2937]">Key Results: </span>
                              <span className="text-[#5F6670]">{paper.results}</span>
                            </div>
                          )}
                          {paper.limitations && (
                            <div>
                              <span className="font-semibold text-[#1F2937]">Limitations: </span>
                              <span className="text-[#5F6670]">{paper.limitations}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {paperReviews.length > 0 && (
                    <div className="p-3 bg-[#DCE8F5]/45 border border-[#BBD1E8] rounded-xl space-y-1.5">
                      {paperReviews.map((rev) => (
                        <div key={rev.id} className="text-sm text-[#1F2937]">
                          <span className="font-semibold text-[#2F5375]">
                            Mentor ({rev.author_name || 'Guide'}):{' '}
                          </span>
                          {rev.comment}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[#E4DFD5] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5F6670]">
                  <div className="space-y-0.5">
                    <div>
                      Added by <strong className="text-[#1F2937]">{paper.added_by_name || 'Member'}</strong>{' '}
                      · {paper.created_at.slice(0, 16)}
                    </div>
                    <div>
                      {paper.status === 'Reviewed' && paper.reviewed_by_name ? (
                        <>
                          Reviewed by <strong className="text-[#3F6857]">{paper.reviewed_by_name}</strong> ·{' '}
                        </>
                      ) : (
                        'Not yet reviewed · '
                      )}
                      Updated {paper.updated_at.slice(0, 16)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {canCommentAsGuide && (
                      <button
                        type="button"
                        onClick={() => {
                          setCommentPaper(paper);
                          setMentorComment('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#DCE8F5] text-[#2F5375] border border-[#BBD1E8] rounded-lg hover:bg-[#CBDCEF] ui-transition"
                      >
                        <MessageSquarePlus className="w-3.5 h-3.5" /> Comment
                      </button>
                    )}
                    {canEdit && (
                      <div className="w-40">
                        <CustomSelect
                          size="sm"
                          value={paper.status}
                          onChange={(val) => quickStatusChange(paper, val as ReadingStatus)}
                          options={READING_STATUSES.map((s) => ({ value: s, label: s }))}
                          ariaLabel={`Reading status for ${paper.title}`}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table / Matrix Comparison View */
        <div className="glass-surface border border-[#E4DFD5] rounded-2xl overflow-x-auto shadow-sm">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#FAF8F3] border-b border-[#E4DFD5] text-xs text-[#5F6670] uppercase tracking-wider">
                <th className="py-3.5 px-4 font-semibold">Resource &amp; Source</th>
                <th className="py-3.5 px-3 font-semibold">Type</th>
                <th className="py-3.5 px-3 font-semibold">Year</th>
                <th className="py-3.5 px-3 font-semibold">Status &amp; Reviewer</th>
                <th className="py-3.5 px-3 font-semibold min-w-[200px]">Gap / Takeaway</th>
                <th className="py-3.5 px-3 font-semibold min-w-[160px]">Methodology</th>
                <th className="py-3.5 px-3 font-semibold min-w-[140px]">Key Results</th>
                <th className="py-3.5 px-3 font-semibold">Added By</th>
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DFD5]">
              {filtered.map((paper) => {
                const rType = paper.resource_type || 'Research Paper';
                return (
                  <tr key={paper.id} className="hover:bg-[#FCFBF8] align-top ui-transition">
                    <td className="py-3.5 px-4">
                      <a
                        href={paper.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-[#1F2937] hover:text-[#4A7BA7] inline-flex items-center gap-1.5"
                      >
                        {paper.title}
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                      {paper.authors && (
                        <div className="text-xs text-[#5F6670] mt-1">{paper.authors}</div>
                      )}
                      <div className="mt-1.5">
                        <RelevanceBadge relevance={paper.relevance} />
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[#1F2937] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-[#FAF8F3] border border-[#E4DFD5] rounded-md">
                        <ResourceTypeIcon type={rType} />
                        {rType}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-medium text-[#1F2937]">
                      {paper.year_published || '—'}
                    </td>
                    <td className="py-3.5 px-3 space-y-1.5">
                      <ReadingStatusBadge status={paper.status} />
                      <div className="text-xs text-[#5F6670]">
                        {paper.status === 'Reviewed' && paper.reviewed_by_name
                          ? `Rev: ${paper.reviewed_by_name}`
                          : 'Unreviewed'}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[#1F2937] leading-relaxed">
                      {paper.research_gap || <span className="text-[#5F6670] italic">Added on review</span>}
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[#5F6670]">{paper.methodology || '—'}</td>
                    <td className="py-3.5 px-3 text-xs text-[#5F6670]">{paper.results || '—'}</td>
                    <td className="py-3.5 px-3 text-xs text-[#5F6670]">
                      <div className="font-medium text-[#1F2937]">{paper.added_by_name || 'Member'}</div>
                      <div>{paper.created_at.slice(0, 10)}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCitationPaper(paper);
                          setCitationStyle('IEEE');
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium bg-[#FAF8F3] border border-[#E4DFD5] rounded-lg hover:bg-[#DCE8F5]"
                      >
                        Cite
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(paper)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-[#FAF8F3] border border-[#E4DFD5] rounded-lg hover:bg-[#EFECE4]"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Generalized Resource Modal */}
      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.2)] overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <ResourceTypeIcon type={resourceType} />
                <h3 className="text-lg font-semibold text-[#1F2937]">
                  {modal.editing ? 'Edit Resource' : 'Add Resource'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModal({ open: false, editing: null })}
                className="p-1.5 text-[#5F6670] rounded-lg hover:bg-[#EFECE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {/* Resource Type Picker */}
                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-2">
                    Resource Type *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {RESOURCE_TYPES.map((typeOption) => {
                      const active = resourceType === typeOption;
                      return (
                        <button
                          key={typeOption}
                          type="button"
                          onClick={() => setResourceType(typeOption)}
                          className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border text-left ui-transition ${
                            active
                              ? 'bg-[#DCE8F5] text-[#22415E] border-[#4A7BA7]'
                              : 'bg-[#FCFBF8] text-[#5F6670] border-[#E4DFD5] hover:border-[#4A7BA7]/60'
                          }`}
                        >
                          <ResourceTypeIcon type={typeOption} />
                          <span className="truncate">{typeOption}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                      Resource Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        resourceType === 'YouTube / Video'
                          ? 'e.g., Stanford CS224N Lecture 8: Self-Attention'
                          : resourceType === 'Website / Article'
                          ? 'e.g., Illustrated Guide to Retrieval-Augmented Generation'
                          : 'Title of the resource'
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                      {isPaper ? 'Year Published' : 'Year (optional)'}
                    </label>
                    <input
                      type="number"
                      min={1900}
                      max={2100}
                      value={yearPublished}
                      onChange={(e) => setYearPublished(e.target.value)}
                      placeholder="2026"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                      Resource Link / URL *
                    </label>
                    <input
                      type="url"
                      required
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder={
                        resourceType === 'YouTube / Video'
                          ? 'https://youtube.com/watch?v=...'
                          : 'https://...'
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                      {creatorLabel}
                    </label>
                    <input
                      type="text"
                      required={isPaper}
                      value={authors}
                      onChange={(e) => setAuthors(e.target.value)}
                      placeholder={creatorPlaceholder}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Description / Summary *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What does this resource cover and why is it relevant?"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                      Reading / Watch Status
                    </label>
                    <CustomSelect
                      value={status}
                      onChange={(val) => setStatus(val as ReadingStatus)}
                      options={READING_STATUSES.map((s) => ({ value: s, label: s }))}
                      ariaLabel="Reading status"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                      Added By
                    </label>
                    <div className="px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px] text-[#1F2937] font-medium truncate">
                      {modal.editing?.added_by_name || currentUser.name}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                      Relevance
                    </label>
                    <CustomSelect
                      value={relevance}
                      onChange={(val) => setRelevance(val as RelevanceLevel)}
                      options={RELEVANCE_LEVELS.map((rel) => ({ value: rel, label: rel }))}
                      ariaLabel="Relevance"
                    />
                  </div>
                </div>

                {/* Only ask for Research Gap & Reviewed By when marked as Reviewed */}
                {status === 'Reviewed' ? (
                  <div className="p-4 bg-[#EAF2EE]/75 border border-[#C6DDD2] rounded-xl space-y-3">
                    <div>
                      <label className="block text-sm font-semibold text-[#3F6857] mb-1.5">
                        {isPaper
                          ? 'Research Gap Identified *'
                          : 'Key Takeaway / Gap Identified *'}
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={researchGap}
                        onChange={(e) => setResearchGap(e.target.value)}
                        placeholder={
                          isPaper
                            ? 'What limitation or open question does this paper leave unaddressed?'
                            : 'Summarize the key takeaways or gaps discovered after reviewing this resource...'
                        }
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FFFFFF] border border-[#C6DDD2] rounded-[10px]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                        Reviewed By
                      </label>
                      <CustomSelect
                        value={reviewedBy}
                        onChange={setReviewedBy}
                        options={teamMembers.map((m) => ({
                          value: String(m.user_id),
                          label: m.name,
                        }))}
                        ariaLabel="Reviewed by"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="px-3.5 py-2.5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl text-xs text-[#5F6670]">
                    <strong>Research Gap &amp; Reviewer</strong> will be requested later when you
                    mark this resource as <strong>Reviewed</strong>.
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                    Personal / Team Notes (How this applies to our project)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                  />
                </div>

                {/* Collapsible Optional Structured Fields */}
                <div className="border border-[#E4DFD5] rounded-xl bg-[#FAF8F3] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowOptional(!showOptional)}
                    className="w-full px-4 py-3 text-xs font-semibold text-[#1F2937] flex items-center justify-between"
                  >
                    <span>
                      Optional Technical &amp; Matrix Fields (Methodology, Dataset, Metrics,
                      Limitations, Tags)
                    </span>
                    {showOptional ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showOptional && (
                    <div className="p-4 pt-2 space-y-3 border-t border-[#E4DFD5] bg-[#FFFFFF]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#1F2937] mb-1">
                            Methodology / Algorithm / Approach
                          </label>
                          <input
                            type="text"
                            value={methodology}
                            onChange={(e) => setMethodology(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#1F2937] mb-1">
                            Dataset / Tooling Used
                          </label>
                          <input
                            type="text"
                            value={dataset}
                            onChange={(e) => setDataset(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#1F2937] mb-1">
                            Key Results / Metrics
                          </label>
                          <input
                            type="text"
                            value={results}
                            onChange={(e) => setResults(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#1F2937] mb-1">
                            Limitations
                          </label>
                          <input
                            type="text"
                            value={limitations}
                            onChange={(e) => setLimitations(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#1F2937] mb-1">
                          Custom Tags (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={tagsInput}
                          onChange={(e) => setTagsInput(e.target.value)}
                          placeholder="e.g., rag, tutorial, evaluation, video"
                          className="w-full px-3 py-2 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 bg-[#FAF8F3]/90 border-t border-[#E4DFD5] flex justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setModal({ open: false, editing: null })}
                  className="px-4 py-2 text-sm font-medium bg-[#FFFFFF] border border-[#E4DFD5] rounded-[10px] hover:bg-[#EFECE4]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px]"
                >
                  Save Resource
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark as Reviewed Modal (prompts for Research Gap / Key Takeaway when marking Reviewed) */}
      {reviewCaptureModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.2)] overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1F2937]">Mark Resource as Reviewed</h3>
              <button
                type="button"
                onClick={() => setReviewCaptureModal(null)}
                className="p-1.5 text-[#5F6670] rounded-lg hover:bg-[#EFECE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitReviewCapture} className="p-6 space-y-4">
              <div className="text-sm font-medium text-[#1F2937]">{reviewCaptureModal.title}</div>
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  {reviewCaptureModal.resource_type === 'Research Paper'
                    ? 'Research Gap Identified *'
                    : 'Key Takeaway / Gap Identified *'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={captureGap}
                  onChange={(e) => setCaptureGap(e.target.value)}
                  placeholder="Now that you've reviewed this resource, what limitation, research gap, or key takeaway did you identify?"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1F2937] mb-1.5">
                  Reviewed By
                </label>
                <CustomSelect
                  value={captureReviewer}
                  onChange={setCaptureReviewer}
                  options={teamMembers.map((m) => ({
                    value: String(m.user_id),
                    label: m.name,
                  }))}
                  ariaLabel="Reviewed by"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2 border-t border-[#E4DFD5]">
                <button
                  type="button"
                  onClick={() => setReviewCaptureModal(null)}
                  className="px-4 py-2 text-sm bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px]"
                >
                  Save &amp; Mark Reviewed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Citation Export Modal */}
      {citationPaper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.2)] overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1F2937]">Export Citation</h3>
              <button
                type="button"
                onClick={() => setCitationPaper(null)}
                className="p-1.5 text-[#5F6670] rounded-lg hover:bg-[#EFECE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex gap-2">
                {(['IEEE', 'APA', 'BibTeX'] as const).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => {
                      setCitationStyle(style);
                      setCopiedCitation(false);
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border ui-transition ${
                      citationStyle === style
                        ? 'bg-[#4A7BA7] text-white border-[#4A7BA7]'
                        : 'bg-[#FAF8F3] text-[#1F2937] border-[#E4DFD5]'
                    }`}
                  >
                    {style}
                  </button>
                ))}
              </div>
              <pre className="p-4 text-xs font-mono-code bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl whitespace-pre-wrap break-words text-[#1F2937]">
                {formatCitation(citationPaper, citationStyle)}
              </pre>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCopyCitation}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition"
                >
                  {copiedCitation ? (
                    <>
                      <Check className="w-4 h-4" /> Copied {citationStyle}
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" /> Copy {citationStyle}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mentor Comment Modal */}
      {commentPaper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-md glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.2)] overflow-hidden">
            <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#1F2937]">Comment on Resource</h3>
              <button
                type="button"
                onClick={() => setCommentPaper(null)}
                className="p-1.5 text-[#5F6670] rounded-lg hover:bg-[#EFECE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitMentorComment} className="p-6 space-y-4">
              <div className="text-sm text-[#5F6670] font-medium">{commentPaper.title}</div>
              <textarea
                rows={3}
                required
                value={mentorComment}
                onChange={(e) => setMentorComment(e.target.value)}
                placeholder="Share literature guidance, methodological questions, or comparison suggestions..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-[10px]"
              />
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCommentPaper(null)}
                  className="px-4 py-2 text-sm bg-[#FAF8F3] border border-[#E4DFD5] rounded-[10px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px]"
                >
                  Post Comment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
