import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate } from "@/lib/router-compat";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { getSignedFileUrl } from "@/lib/storageUrls";
import { getBunnyEmbedUrl } from "@/lib/bunnyVideo";
import {
  FileText,
  Send,
  Loader2,
  MessageSquare,
  Video,
  X,
  ArrowRight,
  ExternalLink,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import AudioRecorder from "@/components/AudioRecorder";
import AudioPlayer from "@/components/AudioPlayer";
import NoIndex from "@/components/NoIndex";

interface Lecture {
  id: string;
  title: string;
  subject: string | null;
  teacher_id: string;
  student_id: string;
  video_url: string | null;
  pdf_url: string | null;
  zoom_url: string | null;
  bunny_video_id: string | null;
}

interface ChatMsg {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  audio_url?: string | null;
}

const LectureView = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { t, tr } = useLanguage();
  const navigate = useNavigate();
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [signedVideoUrl, setSignedVideoUrl] = useState<string | null>(null);
  const [bunnyEmbedUrl, setBunnyEmbedUrl] = useState<string | null>(null);
  const [signedPdfUrl, setSignedPdfUrl] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [newMsg, setNewMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () =>
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });

  const fetchLecture = useCallback(async () => {
    if (!id || !user) return;
    const { data } = await supabase
      .from("lectures")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!data) {
      setLoading(false);
      return;
    }

    // Authorization check: only the lecture's teacher or student may view it
    if (data.teacher_id !== user.id && data.student_id !== user.id) {
      toast.error(t("lecture_access_denied"));
      navigate("/", { replace: true });
      return;
    }

    setLecture(data as Lecture);

    // Bunny.net Stream takes priority — short-lived signed embed URL with watermark
    if (data.bunny_video_id) {
      try {
        const url = await getBunnyEmbedUrl(data.id);
        setBunnyEmbedUrl(url);
      } catch (e) {
        console.error("Bunny token failed:", e);
      }
      // PDF still uses Supabase signed URL
      if (data.pdf_url) {
        const pUrl = await getSignedFileUrl("lecture-pdfs", data.pdf_url, 3600);
        setSignedPdfUrl(pUrl);
      }
    } else {
      // Legacy: Supabase Storage signed URLs (1h expiry)
      const [vUrl, pUrl] = await Promise.all([
        data.video_url
          ? getSignedFileUrl("lecture-videos", data.video_url, 3600)
          : Promise.resolve(null),
        data.pdf_url
          ? getSignedFileUrl("lecture-pdfs", data.pdf_url, 3600)
          : Promise.resolve(null),
      ]);
      setSignedVideoUrl(vUrl);
      setSignedPdfUrl(pUrl);
    }

    setLoading(false);
  }, [id, user, navigate, t]);

  const fetchMessages = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("lecture_id", id)
      .order("created_at", { ascending: true });
    if (data) setMessages(data as ChatMsg[]);
  }, [id]);

  useEffect(() => {
    fetchLecture();
    fetchMessages();
  }, [fetchLecture, fetchMessages]);

  // Auto-refresh Bunny token every 8 minutes (token expires after 10)
  useEffect(() => {
    if (!lecture?.bunny_video_id) return;
    const interval = setInterval(
      async () => {
        try {
          const url = await getBunnyEmbedUrl(lecture.id);
          setBunnyEmbedUrl(url);
        } catch (e) {
          console.error("Bunny token refresh failed:", e);
        }
      },
      8 * 60 * 1000,
    );
    return () => clearInterval(interval);
  }, [lecture?.id, lecture?.bunny_video_id]);

  // Anti-piracy: block right-click, common shortcuts (PrintScreen, Ctrl+S/P, F12, DevTools)
  useEffect(() => {
    if (!bunnyEmbedUrl) return;
    const blockContextMenu = (e: MouseEvent) => e.preventDefault();
    const blockKeys = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      // PrintScreen
      if (e.key === "PrintScreen") {
        navigator.clipboard?.writeText("").catch(() => {});
        toast.warning(tr("التقاط الشاشة ممنوع", "Screenshots aren't allowed"));
        e.preventDefault();
        return;
      }
      // F12 / DevTools
      if (e.key === "F12") {
        e.preventDefault();
        return;
      }
      // Ctrl/Cmd + S, P, U, Shift+I, Shift+J, Shift+C
      if ((e.ctrlKey || e.metaKey) && ["s", "p", "u"].includes(k)) {
        e.preventDefault();
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        ["i", "j", "c"].includes(k)
      ) {
        e.preventDefault();
      }
    };
    document.addEventListener("contextmenu", blockContextMenu);
    document.addEventListener("keydown", blockKeys);
    return () => {
      document.removeEventListener("contextmenu", blockContextMenu);
      document.removeEventListener("keydown", blockKeys);
    };
  }, [bunnyEmbedUrl, tr]);

  // Real-time chat subscription
  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`chat-${id}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `lecture_id=eq.${id}`,
        },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as ChatMsg]);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!newMsg.trim() || !user || !id) return;
    // Authorization: only teacher or student of this lecture can send messages
    if (
      lecture &&
      user.id !== lecture.teacher_id &&
      user.id !== lecture.student_id
    )
      return;
    setSending(true);
    await supabase
      .from("chat_messages")
      .insert({ lecture_id: id, sender_id: user.id, content: newMsg.trim() });
    setNewMsg("");
    setSending(false);
  };

  const handleAudioRecorded = async (audioUrl: string) => {
    if (!user || !id) return;
    if (
      lecture &&
      user.id !== lecture.teacher_id &&
      user.id !== lecture.student_id
    )
      return;
    await supabase.from("chat_messages").insert({
      lecture_id: id,
      sender_id: user.id,
      content: t("audio_message"),
      audio_url: audioUrl,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary" size={32} />
      </div>
    );
  }

  if (!lecture) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4">
        <p className="text-muted-foreground">{t("lecture_not_found")}</p>
        <button onClick={() => navigate(-1)} className="btn-primary text-sm">
          {t("go_back")}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-var(--navbar-h))] bg-background flex flex-col">
      <NoIndex title="Lecture" />
      {/* Sub-header */}
      <div
        className="sticky bg-card border-b px-4 py-2 flex items-center justify-between z-40 shadow-sm"
        style={{ top: "var(--navbar-h)" }}
      >
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowRight size={20} />
          </button>
          <div>
            <h1 className="font-bold text-sm">{lecture.title}</h1>
            {lecture.subject && (
              <p className="text-muted-foreground text-xs">{lecture.subject}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Zoom link — visible to both teacher and student */}
          {lecture.zoom_url && (
            <a
              href={lecture.zoom_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <ExternalLink size={14} />
              {t("join_zoom")}
            </a>
          )}
          {/* PDF — visible to both teacher and student */}
          {signedPdfUrl && (
            <button
              onClick={() => setPdfOpen(!pdfOpen)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                pdfOpen
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-foreground hover:bg-secondary/80"
              }`}
            >
              <FileText size={14} />
              {pdfOpen ? t("hide_file") : t("show_file")}
            </button>
          )}
          <button
            onClick={() => setChatOpen(!chatOpen)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              chatOpen
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-foreground hover:bg-secondary/80"
            }`}
          >
            <MessageSquare size={14} />
            {chatOpen ? t("hide_chat") : t("open_chat")}
          </button>
        </div>
      </div>

      {/* Main layout: PDF | Video | Chat */}
      <div className="flex-1 flex h-[calc(100vh-var(--navbar-h)-49px)] overflow-hidden">
        {/* PDF panel — RIGHT in RTL */}
        <AnimatePresence>
          {pdfOpen && signedPdfUrl && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 380, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="border-l bg-card flex-col overflow-hidden hidden lg:flex"
            >
              <div className="p-2 border-b flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <FileText size={14} className="text-primary" />
                  {t("material_file")}
                </span>
                <button
                  onClick={() => setPdfOpen(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="flex-1">
                <iframe
                  src={`https://docs.google.com/gview?url=${encodeURIComponent(
                    signedPdfUrl,
                  )}&embedded=true`}
                  className="w-full h-full"
                  title="PDF Viewer"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Video — CENTER */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 flex items-center justify-center p-4">
            {bunnyEmbedUrl ? (
              <div className="w-full max-w-5xl">
                <div className="aspect-video bg-foreground/5 rounded-2xl overflow-hidden relative">
                  <iframe
                    src={bunnyEmbedUrl}
                    loading="lazy"
                    className="w-full h-full border-0"
                    allow="accelerometer;gyroscope;autoplay;encrypted-media;picture-in-picture;"
                    allowFullScreen
                    title={lecture.title}
                  />
                  {/* Floating watermark overlay — visible in any screen recording */}
                  <div
                    className="pointer-events-none absolute inset-0 overflow-hidden select-none"
                    aria-hidden="true"
                  >
                    <div
                      className="absolute text-white/30 text-xs font-bold whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] watermark-float"
                      style={{ top: "10%", left: "5%" }}
                    >
                      {user?.email} • OSTAZE
                    </div>
                    <div
                      className="absolute text-white/25 text-[0.65rem] font-bold whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] watermark-float-2"
                      style={{ bottom: "15%", right: "5%" }}
                    >
                      {user?.email}
                    </div>
                  </div>
                </div>
                <p className="text-[0.65rem] text-muted-foreground/70 text-center mt-2">
                  {tr(
                    `🔒 محمي بتشفير. أي محاولة تسجيل/توزيع تحمل بصمة حسابك (${user?.email ?? ""}) ومخالفة لشروط الاستخدام.`,
                    `🔒 Encrypted. Any recording or sharing carries your account's fingerprint (${user?.email ?? ""}) and breaks the terms of use.`,
                  )}
                </p>
              </div>
            ) : signedVideoUrl ? (
              <div className="w-full max-w-5xl">
                <div className="aspect-video bg-foreground/5 rounded-2xl overflow-hidden">
                  <video
                    src={signedVideoUrl}
                    controls
                    className="w-full h-full object-contain"
                    controlsList="nodownload"
                  />
                </div>
              </div>
            ) : lecture.bunny_video_id ? (
              <div className="text-center">
                <Loader2
                  size={32}
                  className="mx-auto animate-spin text-primary mb-3"
                />
                <p className="text-muted-foreground text-sm">
                  {tr(
                    "جاري تجهيز الفيديو المشفّر...",
                    "Preparing the encrypted video...",
                  )}
                </p>
              </div>
            ) : (
              <div className="text-center">
                <Video
                  size={48}
                  className="mx-auto text-muted-foreground/30 mb-3"
                />
                <p className="text-muted-foreground">{t("no_video")}</p>
              </div>
            )}
          </div>

          {/* PDF panel — mobile, below video */}
          {pdfOpen && signedPdfUrl && (
            <div className="lg:hidden border-t bg-card flex flex-col h-[50vh]">
              <div className="p-2 border-b flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <FileText size={14} className="text-primary" />
                  {t("material_file")}
                </span>
                <button
                  onClick={() => setPdfOpen(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="flex-1">
                <iframe
                  src={`https://docs.google.com/gview?url=${encodeURIComponent(
                    signedPdfUrl,
                  )}&embedded=true`}
                  className="w-full h-full"
                  title="PDF Viewer"
                />
              </div>
            </div>
          )}
        </div>

        {/* Chat panel — LEFT in RTL */}
        <AnimatePresence>
          {chatOpen && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 320, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="border-l bg-card flex flex-col overflow-hidden"
            >
              <div className="p-3 border-b flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageSquare size={16} className="text-primary" />
                  <h3 className="font-bold text-sm">{t("open_chat")}</h3>
                </div>
                <button
                  onClick={() => setChatOpen(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {messages.length === 0 && (
                  <p className="text-muted-foreground text-xs text-center mt-8">
                    {t("no_messages_yet")}
                  </p>
                )}
                {messages.map((msg) => {
                  const isMe = msg.sender_id === user?.id;
                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm ${
                          isMe
                            ? "bg-primary text-primary-foreground rounded-br-sm"
                            : "bg-secondary text-foreground rounded-bl-sm"
                        }`}
                      >
                        {msg.audio_url ? (
                          <AudioPlayer src={msg.audio_url} isMe={isMe} />
                        ) : (
                          msg.content
                        )}
                        <div
                          className={`text-[0.6rem] mt-1 ${
                            isMe
                              ? "text-primary-foreground/60"
                              : "text-muted-foreground"
                          }`}
                        >
                          {new Date(msg.created_at).toLocaleTimeString(
                            tr("ar", "en-GB"),
                            {
                              hour: "2-digit",
                              minute: "2-digit",
                            },
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              <div className="p-3 border-t">
                <div className="flex gap-2">
                  <input
                    value={newMsg}
                    onChange={(e) => setNewMsg(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={t("type_message")}
                    className="input-base flex-1 !py-2 text-sm"
                    disabled={sending}
                  />
                  {user && id && (
                    <AudioRecorder
                      onRecorded={handleAudioRecorded}
                      disabled={sending}
                      userId={user.id}
                      lectureId={id}
                    />
                  )}
                  <motion.button
                    whileTap={{ scale: 0.9 }}
                    onClick={handleSend}
                    disabled={sending || !newMsg.trim()}
                    className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-50"
                  >
                    <Send size={16} />
                  </motion.button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default LectureView;
