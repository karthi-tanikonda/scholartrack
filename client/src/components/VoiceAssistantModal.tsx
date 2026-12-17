import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Mic, MicOff, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { MemberRole, RosterMember } from '../types';
import { ExtractedPreviewEditor, type PreviewBundle } from './ExtractedPreviewEditor';

interface VoiceAssistantModalProps {
  teamId: number;
  myRole: MemberRole;
  roster: RosterMember[];
  onClose: () => void;
  onApplied: () => Promise<void>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const EXAMPLE_COMMANDS = [
  'Create milestone Phase 2 Evaluation from tomorrow to Dec 30',
  'Add task for Marcus to run baseline benchmarks due next Friday',
  'Mark GPU training task as blocked waiting for cluster quota',
];

export function VoiceAssistantModal({
  teamId,
  myRole,
  roster,
  onClose,
  onApplied,
}: VoiceAssistantModalProps) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [speechSupported, setSpeechSupported] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [usedAi, setUsedAi] = useState(false);
  const [bundle, setBundle] = useState<PreviewBundle | null>(null);
  const [successMsg, setSuccessMsg] = useState('');

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setSpeechSupported(false);
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onresult = (event: any) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += res[0].transcript + ' ';
        } else {
          interimChunk += res[0].transcript;
        }
      }
      if (finalChunk) {
        setTranscript((prev) => `${prev} ${finalChunk}`.trim());
      }
      setInterimText(interimChunk);
    };

    rec.onerror = (event: any) => {
      setListening(false);
      if (event.error === 'not-allowed') {
        setError('Microphone permission was denied. You can still type your request below.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setError(`Voice capture error: ${event.error}`);
      }
    };

    rec.onend = () => {
      setListening(false);
      setInterimText('');
    };

    recognitionRef.current = rec;
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const toggleListening = () => {
    setError('');
    if (!recognitionRef.current) return;
    if (listening) {
      recognitionRef.current.stop();
      setListening(false);
    } else {
      setSuccessMsg('');
      try {
        recognitionRef.current.start();
        setListening(true);
      } catch {
        setError('Unable to start microphone. Please check browser permissions.');
      }
    }
  };

  const handleAnalyze = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const combined = `${transcript} ${interimText}`.trim();
    if (!combined) {
      setError('Please speak into your microphone or type a project command first.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }

    setError('');
    setSuccessMsg('');
    setAnalyzing(true);
    try {
      const res = await apiFetch<{
        extracted: {
          milestones: any[];
          tasks: any[];
          research_resources: any[];
          checkins: any[];
        };
        usedAi: boolean;
      }>(`/api/teams/${teamId}/analyze-voice`, {
        method: 'POST',
        body: JSON.stringify({ transcript: combined }),
      });

      setUsedAi(res.usedAi);
      const isMember = myRole === 'member';
      setBundle({
        milestones: (res.extracted.milestones || []).map((m) => ({
          ...m,
          included: isMember,
        })),
        tasks: (res.extracted.tasks || []).map((t) => ({
          ...t,
          included: isMember,
        })),
        research_resources: (res.extracted.research_resources || []).map((r) => ({
          ...r,
          included: true,
        })),
        checkins: (res.extracted.checkins || []).map((c) => ({
          ...c,
          included: isMember,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze voice request.');
    } finally {
      setAnalyzing(false);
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
          source: 'voice',
          milestones: bundle.milestones.filter((m) => m.included),
          tasks: bundle.tasks.filter((t) => t.included),
          research_resources: bundle.research_resources.filter((r) => r.included),
          checkins: bundle.checkins.filter((c) => c.included),
        }),
      });
      const c = res.created;
      setSuccessMsg(
        `Created ${c.milestonesCreated} milestones, ${c.tasksCreated} tasks, ${c.resourcesCreated} resources, and ${c.checkinsCreated} check-ins.`
      );
      await onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create items from voice.');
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
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col glass-surface border border-[#E4DFD5] rounded-2xl shadow-[0_20px_50px_-12px_rgba(31,41,55,0.22)] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF8F3]/85 border-b border-[#E4DFD5] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Mic className="w-5 h-5 text-[#4A7BA7]" />
            <div>
              <h3 className="text-lg font-semibold text-[#1F2937]">Voice Project Assistant</h3>
              <p className="text-xs text-[#5F6670]">
                Speak tasks, deadlines, assignees, milestones, or resource links—we&apos;ll extract
                and create them automatically.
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

          {/* Microphone Control */}
          <div className="p-5 bg-[#FAF8F3] border border-[#E4DFD5] rounded-xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                disabled={!speechSupported}
                onClick={toggleListening}
                className={`w-12 h-12 rounded-xl flex items-center justify-center text-white shadow-sm ui-transition ${
                  listening
                    ? 'bg-[#A65347] hover:bg-[#8E4338] animate-pulse'
                    : 'bg-[#4A7BA7] hover:bg-[#3A658C]'
                } disabled:opacity-50`}
                aria-label={listening ? 'Stop recording' : 'Start voice recording'}
              >
                {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              <div>
                <div className="text-sm font-semibold text-[#1F2937]">
                  {!speechSupported
                    ? 'Browser Speech Recognition Unavailable'
                    : listening
                    ? 'Listening... Speak your tasks or deadlines'
                    : 'Tap the microphone and speak'}
                </div>
                <div className="text-xs text-[#5F6670]">
                  {speechSupported
                    ? 'Click again when finished, then click Analyze Request.'
                    : 'Type or paste your request directly in the box below.'}
                </div>
              </div>
            </div>

            {transcript && (
              <button
                type="button"
                onClick={() => {
                  setTranscript('');
                  setInterimText('');
                  setBundle(null);
                  setSuccessMsg('');
                }}
                className="text-xs font-medium text-[#5F6670] hover:text-[#94483E]"
              >
                Clear Transcript
              </button>
            )}
          </div>

          <form onSubmit={handleAnalyze} className="space-y-3">
            <textarea
              rows={3}
              value={interimText ? `${transcript} ${interimText}`.trim() : transcript}
              onChange={(e) => {
                setTranscript(e.target.value);
                setInterimText('');
              }}
              placeholder="e.g., Create milestone Phase 2 from tomorrow to Dec 30, and add a task for Marcus to run ablation tests due next Friday..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#FCFBF8] border border-[#DDD7CA] rounded-xl focus:outline-none focus:border-[#4A7BA7]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_COMMANDS.map((ex, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setTranscript(ex)}
                    className="px-2.5 py-1 text-[11px] bg-[#FAF8F3] border border-[#E4DFD5] text-[#5F6670] hover:border-[#4A7BA7] hover:text-[#1F2937] rounded-lg ui-transition"
                  >
                    Try: &ldquo;{ex.slice(0, 38)}...&rdquo;
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={analyzing}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#4A7BA7] hover:bg-[#3A658C] rounded-[10px] ui-transition disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" />
                {analyzing ? 'Analyzing...' : 'Analyze Request'}
              </button>
            </div>
          </form>

          {bundle && (
            <div className="space-y-3 pt-2 border-t border-[#E4DFD5]">
              <div className="flex items-center justify-between text-xs text-[#5F6670]">
                <span className="font-semibold text-[#1F2937]">Detected Actions Preview</span>
                <span>{usedAi ? 'Parsed with Gemini AI' : 'Parsed with Smart NLP Engine'}</span>
              </div>
              <ExtractedPreviewEditor
                bundle={bundle}
                onChange={setBundle}
                roster={roster}
                myRole={myRole}
              />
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
                ? 'Creating...'
                : `Create ${selectedCount} Selected Item${selectedCount === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
