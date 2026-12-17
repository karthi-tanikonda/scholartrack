import { useState } from 'react';
import { CheckCircle2, Download, FileJson, Upload, X } from 'lucide-react';
import { apiFetch } from '../api';

interface DataTransferModalProps {
  teamId: number;
  teamName: string;
  canImport: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

interface ParsedBackupPreview {
  raw: Record<string, unknown>;
  schema_version: string;
  exported_at?: string;
  team_name?: string;
  counts: {
    milestones: number;
    tasks: number;
    research_resources: number;
    weekly_checkins: number;
    meeting_minutes: number;
  };
}

interface ImportSummary {
  teamUpdated: boolean;
  milestonesUpdated: number;
  milestonesAdded: number;
  tasksUpdated: number;
  tasksAdded: number;
  resourcesUpdated: number;
  resourcesAdded: number;
  checkinsUpdated: number;
  checkinsAdded: number;
  minutesUpdated: number;
  minutesAdded: number;
}

export function DataTransferModal({
  teamId,
  teamName,
  canImport,
  onClose,
  onImported,
}: DataTransferModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');
  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null);
  const [fileName, setFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState('');

  const handleDownload = async () => {
    setError('');
    setDownloadMsg('');
    setDownloading(true);
    try {
      const data = await apiFetch<Record<string, unknown>>(`/api/teams/${teamId}/export`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const slug = teamName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug || 'workspace'}-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDownloadMsg('Complete workspace export downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export workspace data.');
    } finally {
      setDownloading(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    setImportSummary(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, any>;
      if (!parsed || typeof parsed !== 'object' || parsed.schema_version !== '1.0') {
        setError('Invalid file format. Please select a ScholarTrack v1.0 workspace export (.json).');
        setPreview(null);
        return;
      }

      setFileName(file.name);
      setPreview({
        raw: parsed,
        schema_version: parsed.schema_version,
        exported_at: parsed.exported_at,
        team_name: parsed.team?.name,
        counts: {
          milestones: Array.isArray(parsed.milestones) ? parsed.milestones.length : 0,
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks.length : 0,
          research_resources: Array.isArray(parsed.research_resources)
            ? parsed.research_resources.length
            : 0,
          weekly_checkins: Array.isArray(parsed.weekly_checkins)
            ? parsed.weekly_checkins.length
            : 0,
          meeting_minutes: Array.isArray(parsed.meeting_minutes)
            ? parsed.meeting_minutes.length
            : 0,
        },
      });
    } catch {
      setError('Could not parse JSON file. Please verify the file is valid JSON.');
      setPreview(null);
    }
  };

  const handleApplyImport = async () => {
    if (!preview) return;
    setError('');
    setImporting(true);
    try {
      const res = await apiFetch<{ ok: boolean; summary: ImportSummary }>(
        `/api/teams/${teamId}/import`,
        {
          method: 'POST',
          body: JSON.stringify(preview.raw),
        }
      );
      setImportSummary(res.summary);
      await onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply workspace update.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.22)] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <FileJson className="w-5 h-5 text-[#4A7BA7]" />
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">
                Export &amp; Sync Workspace Data
              </h3>
              <p className="text-xs text-[#5F6670]">
                Download a complete JSON snapshot or upload an edited export to update this room.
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

          {/* Export Section */}
          <div className="p-4 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-3">
            <div>
              <div className="text-sm font-semibold text-[#1F2937]">
                1. Export Complete Workspace Data
              </div>
              <p className="text-xs text-[#5F6670] mt-0.5">
                Includes team details, roster, milestones, tasks, research resources, check-ins,
                meeting minutes, mentor reviews, and activity logs.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownload}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {downloading ? 'Preparing Export...' : 'Download Complete Data (.json)'}
              </button>
              {downloadMsg && (
                <span className="text-xs font-medium text-[#3F6857]">{downloadMsg}</span>
              )}
            </div>
          </div>

          {/* Import / Sync Section */}
          <div className="p-4 bg-[#FCFBF8] border border-[#E4DFD5] rounded-xl space-y-3">
            <div>
              <div className="text-sm font-semibold text-[#1F2937]">
                2. Upload Exported Document to Update Workspace
              </div>
              <p className="text-xs text-[#5F6670] mt-0.5">
                Existing records matching IDs in this workspace are updated; new entries in the
                file are added cleanly inside a single atomic transaction.
              </p>
            </div>

            {!canImport ? (
              <div className="p-3 bg-[#FAF8F3] border border-[#E4DFD5] rounded-lg text-xs text-[#5F6670]">
                Only Team Members or Room Admins can upload and apply workspace updates.
              </div>
            ) : (
              <>
                <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-[#D5CFC2] hover:border-[#4A7BA7] rounded-xl bg-[#FFFFFF] cursor-pointer ui-transition">
                  <Upload className="w-5 h-5 text-[#4A7BA7] mb-1.5" />
                  <span className="text-sm font-medium text-[#1F2937]">
                    {fileName ? `Selected: ${fileName}` : 'Choose a ScholarTrack .json export file'}
                  </span>
                  <span className="text-xs text-[#5F6670] mt-0.5">
                    Click to browse from your computer
                  </span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                </label>

                {preview && (
                  <div className="p-4 bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#1F2937]">
                        Source: {preview.team_name || 'Workspace Backup'}
                      </span>
                      {preview.exported_at && (
                        <span className="text-[#5F6670]">
                          Exported {preview.exported_at.slice(0, 16).replace('T', ' ')}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-[#5F6670]">
                      <div>
                        Milestones: <strong className="text-[#1F2937]">{preview.counts.milestones}</strong>
                      </div>
                      <div>
                        Tasks: <strong className="text-[#1F2937]">{preview.counts.tasks}</strong>
                      </div>
                      <div>
                        Resources:{' '}
                        <strong className="text-[#1F2937]">{preview.counts.research_resources}</strong>
                      </div>
                      <div>
                        Check-ins:{' '}
                        <strong className="text-[#1F2937]">{preview.counts.weekly_checkins}</strong>
                      </div>
                      <div>
                        Meeting Minutes:{' '}
                        <strong className="text-[#1F2937]">{preview.counts.meeting_minutes}</strong>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={importing}
                        onClick={handleApplyImport}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition disabled:opacity-60"
                      >
                        <Upload className="w-4 h-4" />
                        {importing ? 'Syncing Workspace...' : 'Apply Update to Workspace'}
                      </button>
                    </div>
                  </div>
                )}

                {importSummary && (
                  <div className="p-4 bg-[#EAF2EE] border border-[#C6DDD2] rounded-xl text-xs text-[#3F6857] space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-sm">
                      <CheckCircle2 className="w-4 h-4" /> Workspace Updated Successfully
                    </div>
                    <div>
                      Milestones: {importSummary.milestonesUpdated} updated,{' '}
                      {importSummary.milestonesAdded} added · Tasks: {importSummary.tasksUpdated}{' '}
                      updated, {importSummary.tasksAdded} added · Resources:{' '}
                      {importSummary.resourcesUpdated} updated, {importSummary.resourcesAdded} added
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-[#FAF8F3]/90 border-t border-[#E4DFD5] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium bg-[#FFFFFF] border border-[#E4DFD5] rounded-[10px] hover:bg-[#EFECE4]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
