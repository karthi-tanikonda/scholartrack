import { Trash2, X } from 'lucide-react';

interface DeleteRoomModalProps {
  teamName: string;
  busy?: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteRoomModal({
  teamName,
  busy = false,
  error = '',
  onCancel,
  onConfirm,
}: DeleteRoomModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/30 backdrop-blur-sm p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="w-full max-w-md bg-[#FCFBF8]/95 backdrop-blur-md border border-[#E4DFD5] rounded-xl shadow-[0_20px_50px_rgba(31,41,55,0.18)] p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#F9EDEB] text-[#B45343] border border-[#E8C5BF] flex items-center justify-center shrink-0 mt-0.5">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#1F2937]">Delete Project Room?</h2>
              <p className="text-sm text-[#5F6670] mt-1 leading-relaxed">
                This will permanently delete{' '}
                <strong className="text-[#1F2937]">{teamName}</strong> along with all milestones,
                tasks, research resources, check-ins, and invite links.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="p-1.5 rounded-md text-[#5F6670] hover:text-[#1F2937] hover:bg-[#F5F2EB] transition-colors cursor-pointer"
            aria-label="Close delete confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 text-sm bg-[#F6EAE8] border border-[#E4C7C2] text-[#94483E] rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E4DFD5]">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-md border border-[#E4DFD5] bg-[#FFFFFF] text-sm font-medium text-[#1F2937] hover:bg-[#F5F2EB] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="px-4 py-2 rounded-md bg-[#B45343] text-white text-sm font-medium hover:bg-[#994234] transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Deleting...' : 'Yes, Delete Room'}
          </button>
        </div>
      </div>
    </div>
  );
}
