import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../services/api';

function formatChatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function StudioChatWidget({
  currentUser,
  isOpen = false,
  onToggleOpen,
  contextGear = null,
  onClearContextGear,
  onRequireAuth,
}) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const messagesEndRef = useRef(null);

  const isCustomer = Boolean(currentUser && currentUser.role === 'customer');

  const fetchMessages = useCallback(async () => {
    if (!isCustomer) {
      setMessages([]);
      return;
    }
    try {
      const res = await apiRequest('/customer/chat');
      const nextList = Array.isArray(res?.messages) ? res.messages : [];
      setMessages((prev) => {
        const prevLastId = prev[prev.length - 1]?.id ?? null;
        const nextLastId = nextList[nextList.length - 1]?.id ?? null;
        if (prev.length === nextList.length && prevLastId === nextLastId) {
          return prev;
        }
        return nextList;
      });
      setError('');
    } catch {
      // Keep current messages on transient polling failure
    }
  }, [isCustomer]);

  useEffect(() => {
    if (!isOpen || !isCustomer) return;
    setLoading(true);
    fetchMessages().finally(() => setLoading(false));

    const interval = setInterval(fetchMessages, 2000);
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchMessages();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isOpen, isCustomer, fetchMessages]);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages.length]);

  function handleFabClick() {
    if (!currentUser) {
      if (onRequireAuth) onRequireAuth();
      return;
    }
    if (onToggleOpen) onToggleOpen(!isOpen);
  }

  async function handleSend(e) {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || sending) return;

    if (!currentUser) {
      if (onRequireAuth) onRequireAuth();
      return;
    }

    setSending(true);
    setError('');
    try {
      const created = await apiRequest('/customer/chat', {
        method: 'POST',
        body: {
          message: clean,
          equipment_id: contextGear?.id || null,
        },
      });
      setDraft('');
      setMessages((prev) => [...prev, created]);
      if (onClearContextGear) onClearContextGear();
      await fetchMessages();
    } catch (err) {
      setError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  }

  if (currentUser?.role === 'admin') {
    return null;
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {isOpen && (
        <div className="mb-3 flex h-[430px] max-h-[calc(100vh-7.5rem)] w-80 flex-col overflow-hidden rounded-2xl border border-[#E8D9CD] bg-[#FBF8F4] text-[#302C2A] shadow-2xl sm:w-96">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E8D9CD] bg-[#302C2A] px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="text-xs font-semibold">LENSORA Studio Chat</p>
              <p className="truncate text-[10px] text-[#E8D9CD]">
                Questions about gear, deposits, or pickup slots?
              </p>
            </div>
            <button
              type="button"
              onClick={() => onToggleOpen && onToggleOpen(false)}
              className="shrink-0 rounded-lg px-2 py-1 text-xs text-[#E8D9CD] hover:bg-white/10 hover:text-white"
            >
              Close
            </button>
          </div>

          {contextGear?.name && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E8D9CD] bg-[#F1E9E0] px-3.5 py-2 text-[11px]">
              <span className="truncate font-medium text-[#302C2A]">
                Asking about: <strong>{contextGear.name}</strong>
              </span>
              {onClearContextGear && (
                <button
                  type="button"
                  onClick={onClearContextGear}
                  className="shrink-0 text-[10px] font-semibold text-[#8B7468] hover:text-[#302C2A]"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-white p-3.5">
            {!currentUser ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <p className="text-xs text-[#51443C]">
                  Sign in to message the LENSORA Studio team.
                </p>
                <button
                  type="button"
                  onClick={() => onRequireAuth && onRequireAuth()}
                  className="mt-3 rounded-xl bg-[#302C2A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#51443C]"
                >
                  Sign In
                </button>
              </div>
            ) : loading ? (
              <p className="text-xs text-[#8B7468]">Loading messages...</p>
            ) : messages.length === 0 ? (
              <p className="text-xs text-[#8B7468]">
                Start a conversation with LENSORA Studio. We&apos;ll reply as soon as possible.
              </p>
            ) : (
              <>
                {messages.map((msg) => {
                  const isCustomerMsg = msg.sender_role === 'customer';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isCustomerMsg ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-3 py-2 text-xs leading-snug ${
                          isCustomerMsg
                            ? 'bg-[#302C2A] text-white'
                            : 'border border-[#E8D9CD] bg-[#F7F3EE] text-[#302C2A]'
                        }`}
                      >
                        {msg.equipment_name && (
                          <p
                            className={`mb-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              isCustomerMsg ? 'text-[#E8D9CD]' : 'text-[#8B7468]'
                            }`}
                          >
                            {msg.equipment_name}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap break-words">{msg.message}</p>
                      </div>
                      <span className="mt-0.5 text-[10px] text-[#8B7468]">
                        {isCustomerMsg ? 'You' : msg.sender_name || 'LENSORA Studio'} ·{' '}
                        {formatChatTime(msg.created_at)}
                      </span>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {error && (
            <p className="shrink-0 border-t border-[#E5B8AF] bg-[#F9E4E1] px-3 py-1.5 text-[11px] text-[#8E3528]">
              {error}
            </p>
          )}

          {currentUser && (
            <form
              onSubmit={handleSend}
              className="flex shrink-0 items-center gap-2 border-t border-[#E8D9CD] bg-[#FBF8F4] p-2.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask about gear or availability..."
                className="min-w-0 flex-1 rounded-xl border border-[#E8D9CD] bg-white px-3 py-2 text-xs text-[#302C2A] focus:border-[#302C2A] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="shrink-0 rounded-xl bg-[#302C2A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#51443C] disabled:opacity-50"
              >
                {sending ? '...' : 'Send'}
              </button>
            </form>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleFabClick}
          className="rounded-full border border-[#E8D9CD] bg-[#302C2A] px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:bg-[#51443C]"
        >
          {isOpen ? 'Hide Chat' : 'Chat with Studio'}
        </button>
      </div>
    </div>
  );
}