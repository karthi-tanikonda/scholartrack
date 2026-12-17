import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, FileSpreadsheet, Upload, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { MemberRole, RosterMember } from '../types';
import { ExtractedPreviewEditor, type PreviewBundle } from './ExtractedPreviewEditor';

interface DocumentUploadModalProps {
  teamId: number;
  myRole: MemberRole;
  roster: RosterMember[];
  onClose: () => void;
  onApplied: () => Promise<void>;
}

export function DocumentUploadModal({
  teamId,
  myRole,
  roster,
  onClose,
  onApplied,
}: DocumentUploadModalProps) {
  const [extracting, setExtracting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [fileInfo, setFileInfo] = useState<{
    fileName: string;
    fileType: string;
    rawPreview: string;
    usedAi: boolean;
  } | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [bundle, setBundle] = useState<PreviewBundle | null>(null);
  const [successMsg, setSuccessMsg] = useState('');

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setSuccessMsg('');
    setExtracting(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`/api/teams/${teamId}/extract-document`, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to extract document.');
      }

      setFileInfo({
        fileName: data.fileName,
        fileType: data.fileType,
        rawPreview: data.rawPreview || '',
        usedAi: Boolean(data.usedAi),
      });

      const isMember = myRole === 'member';
      setBundle({
        milestones: (data.extracted.milestones || []).map((m: any) => ({
          ...m,
          included: isMember,
        })),
        tasks: (data.extracted.tasks || []).map((t: any) => ({
          ...t,
          included: isMember,
        })),
        research_resources: (data.extracted.research_resources || []).map((r: any) => ({
          ...r,
          included: true,
        })),
        checkins: (data.extracted.checkins || []).map((c: any) => ({
          ...c,
          included: isMember,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract content from file.');
    } finally {
      setExtracting(false);
    }
  };

  const handleApply = async () => {
    if (!bundle) return;
    setError('');
    setApplying(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        created: {
          milestonesCreated: number;
          tasksCreated: number;
          resourcesCreated: number;
          checkinsCreated: number;
        };
      }>(`/api/teams/${teamId}/apply-extracted`, {
        method: 'POST',
        body: JSON.stringify({
          source: 'document',
          milestones: bundle.milestones.filter((m) => m.included),
          tasks: bundle.tasks.filter((t) => t.included),
          research_resources: bundle.research_resources.filter((r) => r.included),
          checkins: bundle.checkins.filter((c) => c.included),
        }),
      });

      const c = res.created;
      setSuccessMsg(
        `Imported ${c.milestonesCreated} milestones, ${c.tasksCreated} tasks, ${c.resourcesCreated} resources, and ${c.checkinsCreated} check-ins.`
      );
      await onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import extracted items.');
    } finally {
      setApplying(false);
    }
  };

  const selectedCount = bundle
    ? bundle.milestones.filter((m) => m.included).length +
      bundle.tasks.filter((t) => t.included).length +
      bundle.research_resources.filter((r) => r.included).length +
      bundle.checkins.filter((c) => c.included).length
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.22)] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#4A7BA7]" />
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">
                Upload Previous Work (Sheets &amp; Documents)
              </h3>
              <p className="text-xs text-[#5F6670]">
                Upload Excel (.xlsx), CSV, Word (.docx), PDF, or Markdown/Text files to extract
                tasks, milestones, and resources.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#5F6670] hover:text-[#1F2937] rounded-lg hover:bg-[#EFECE4]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {error && (
            <div className="p-3.5 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-xl">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-4 bg-[#EAF2EE] border border-[#C6DDD2] rounded-xl text-sm text-[#3F6857] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-[#D5CFC2] hover:border-[#4A7BA7] rounded-xl bg-[#FFFFFF] cursor-pointer ui-transition">
            <Upload className="w-6 h-6 text-[#4A7BA7] mb-2" />
            <span className="text-sm font-semibold text-[#1F2937]">
              {extracting
                ? 'Extracting content...'
                : fileInfo
                ? `Uploaded: ${fileInfo.fileName}`
                : 'Choose a Spreadsheet or Document'}
            </span>
            <span className="text-xs text-[#5F6670] mt-1">
              Supports .xlsx, .csv, .docx, .pdf, .txt, .md (up to 10 MB)
            </span>
            <input
              type="file"
              accept=".xlsx,.csv,.tsv,.docx,.pdf,.txt,.md"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          {fileInfo && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 bg-[#DCE8F5] text-[#2F5375] rounded-lg font-medium">
                    {fileInfo.fileType}
                  </span>
                  <span className="px-2.5 py-1 bg-[#FAF8F3] border border-[#E4DFD5] text-[#5F6670] rounded-lg">
                    {fileInfo.usedAi ? 'AI-Assisted Extraction' : 'Built-In Smart Parser'}
                  </span>
                </div>
                {fileInfo.rawPreview && (
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="inline-flex items-center gap-1 text-[#4A7BA7] font-medium hover:underline"
                  >
                    {showRawText ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" /> Hide Extracted Text
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" /> View Extracted Text
                      </>
                    )}
                  </button>
                )}
              </div>

              {showRawText && fileInfo.rawPreview && (
                <pre className="p-4 text-xs font-mono-code bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl max-h-48 overflow-y-auto whitespace-pre-wrap text-[#1F2937]">
                  {fileInfo.rawPreview}
                </pre>
              )}

              {bundle && (
                <ExtractedPreviewEditor
                  bundle={bundle}
                  onChange={setBundle}
                  roster={roster}
                  myRole={myRole}
                />
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-[#FAF8F3]/90 border-t border-[#E4DFD5] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium bg-[#FFFFFF] border border-[#E4DFD5] rounded-[10px] hover:bg-[#EFECE4]"
          >
            Close
          </button>
          {bundle && selectedCount > 0 && !successMsg && (
            <button
              type="button"
              disabled={applying}
              onClick={handleApply}
              className="px-5 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] disabled:opacity-60 ui-transition"
            >
              {applying
                ? 'Adding to Project...'
                : `Import ${selectedCount} Selected Item${selectedCount === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
