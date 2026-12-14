import React, { useEffect, useRef, useState } from 'react';
import { Send, Image as ImageIcon, MapPin, ShieldCheck, ExternalLink } from 'lucide-react';
import { TripItinerary } from '../../stores/itinerary.store';
import { SquadChatMessage, useExpenseStore } from '../../stores/expense.store';
import { useAuthStore } from '../../stores/auth.store';
import { subscribeSocketEvent } from '../../realtime/socket';
import { colorForUser, getInitials } from '../../utils/format';
import TravelerProfileModal, { PublicTravelerSeed } from '../common/TravelerProfileModal';

interface Props {
  trip: TripItinerary;
}

export default function SquadChatTab({ trip }: Props) {
  const authUser = useAuthStore((s) => s.user);
  const {
    messagesByTrip,
    fetchTripChat,
    sendTripMessage,
    handleIncomingChatMessage,
  } = useExpenseStore();

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [profileTarget, setProfileTarget] = useState<{
    userId?: string | null;
    seed?: PublicTravelerSeed;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const messages = messagesByTrip[trip.id] || [];

  useEffect(() => {
    fetchTripChat(trip.id);
    const unsub = subscribeSocketEvent('chat:message', (evt) => {
      const payload = evt as { tripId?: string; message?: SquadChatMessage };
      if (payload?.message && (!payload.tripId || payload.tripId === trip.id)) {
        handleIncomingChatMessage(trip.id, payload.message);
      }
    });
    return () => unsub();
  }, [trip.id, fetchTripChat, handleIncomingChatMessage]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    const content = text.trim();
    setText('');
    await sendTripMessage(trip.id, { type: 'TEXT', content });
    setSending(false);
  };

  const handleSendPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      setSending(true);
      await sendTripMessage(trip.id, {
        type: 'IMAGE',
        content: 'Shared a photo',
        fileData: dataUrl,
      });
      setSending(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSendGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('Browser GPS unavailable; sharing trip city center pin.');
      sendTripMessage(trip.id, {
        type: 'LOCATION',
        content: `${trip.destinationCity} Pin`,
        attachment: { lat: 16.0544, lng: 108.2022, placeName: trip.destinationCity },
      });
      return;
    }
    setGpsStatus('Getting live GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsStatus(null);
        await sendTripMessage(trip.id, {
          type: 'LOCATION',
          content: 'Live GPS Location Pin',
          attachment: {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            placeName: 'Shared GPS Location',
          },
        });
      },
      () => {
        setGpsStatus('Location permission denied.');
      },
      { timeout: 8000 }
    );
  };

  return (
    <div className="nx-card flex flex-col h-[540px] lg:h-[600px] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between">
        <div>
          <h3 className="text-sm font-extrabold">Private Squad Chat</h3>
          <p className="text-[11px] text-slate-500">
            Encrypted room strictly for invited trip members · Real-time Socket.IO
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5" /> Squad Only
        </span>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 lg:p-5 space-y-3.5 bg-[#F5F6F2]/60 dark:bg-[#121316]/60">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500">
            Start coordinating meeting spots, photos &amp; live GPS pins with your squad.
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.senderId === authUser?.id;
            const mapsHref =
              msg.attachment?.lat != null && msg.attachment?.lng != null
                ? `https://www.google.com/maps/search/?api=1&query=${msg.attachment.lat},${msg.attachment.lng}`
                : '#';

            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2.5 ${isMe ? 'justify-end' : 'justify-start'}`}
              >
                {/* Sender Avatar beside incoming bubbles (TD-127 Parity) */}
                {!isMe && (
                  <button
                    type="button"
                    data-testid={`web-chat-avatar-${msg.id}`}
                    onClick={() =>
                      setProfileTarget({
                        userId: msg.senderId,
                        seed: {
                          id: msg.senderId,
                          displayName: msg.senderName,
                          avatarUrl: msg.senderAvatarUrl,
                        },
                      })
                    }
                    className="shrink-0"
                    title={msg.senderName}
                  >
                    {msg.senderAvatarUrl ? (
                      <img
                        src={msg.senderAvatarUrl}
                        alt={msg.senderName}
                        className="w-8 h-8 rounded-full object-cover border border-white dark:border-slate-700"
                      />
                    ) : (
                      <div
                        style={{ backgroundColor: colorForUser(msg.senderName) }}
                        className="w-8 h-8 rounded-full text-white text-[11px] font-black flex items-center justify-center"
                      >
                        {getInitials(msg.senderName)}
                      </div>
                    )}
                  </button>
                )}

                <div className={`max-w-[75%] space-y-1 ${isMe ? 'items-end flex flex-col' : ''}`}>
                  {!isMe && (
                    <span className="text-[10px] font-bold text-slate-500 px-1">
                      {msg.senderName}
                    </span>
                  )}

                  {msg.type === 'IMAGE' && msg.attachment?.url ? (
                    <div className="rounded-2xl overflow-hidden border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21]">
                      <img
                        src={msg.attachment.url}
                        alt={msg.content || 'Shared photo'}
                        className="max-h-60 object-cover"
                      />
                    </div>
                  ) : msg.type === 'LOCATION' ? (
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noreferrer"
                      data-testid={`web-chat-location-${msg.id}`}
                      className="block p-3.5 rounded-2xl bg-white dark:bg-[#1C1D21] border border-[#0B7A75]/40 hover:border-[#0B7A75] transition space-y-1"
                    >
                      <div className="text-xs font-extrabold text-[#0B7A75] flex items-center gap-1.5">
                        <MapPin className="w-4 h-4" />
                        <span>{msg.attachment?.placeName || msg.content || 'GPS Location Pin'}</span>
                        <ExternalLink className="w-3 h-3 ml-auto" />
                      </div>
                      {msg.attachment?.lat != null && (
                        <div className="font-mono text-[10px] text-slate-500">
                          {msg.attachment.lat}, {msg.attachment.lng} · Open in Google Maps
                        </div>
                      )}
                    </a>
                  ) : (
                    <div
                      className={`px-4 py-2.5 rounded-2xl text-xs font-medium leading-relaxed ${
                        isMe
                          ? 'bg-[#0E1B2C] text-white dark:bg-[#0B7A75]'
                          : 'bg-white dark:bg-[#1C1D21] border border-[#E3E6E0] dark:border-[#2A2D35]'
                      }`}
                    >
                      {msg.content}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {gpsStatus && (
        <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-950/50 text-[11px] font-bold text-amber-800 dark:text-amber-200">
          {gpsStatus}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSendText}
        className="p-3.5 border-t border-[#E3E6E0] dark:border-[#2A2D35] flex items-center gap-2 bg-white dark:bg-[#1C1D21]"
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handleSendPhoto}
          className="hidden"
        />
        <button
          type="button"
          data-testid="web-chat-photo-btn"
          aria-label="Send photo"
          onClick={() => fileRef.current?.click()}
          className="w-10 h-10 rounded-xl bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-center text-[#0B7A75] hover:border-[#0B7A75] shrink-0"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          data-testid="web-chat-gps-btn"
          aria-label="Send GPS location pin"
          onClick={handleSendGps}
          className="w-10 h-10 rounded-xl bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-center text-[#0B7A75] hover:border-[#0B7A75] shrink-0"
        >
          <MapPin className="w-4 h-4" />
        </button>
        <input
          type="text"
          data-testid="web-chat-text-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message your squad..."
          className="flex-1 h-10 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-medium"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="h-10 px-4 rounded-xl bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>

      <TravelerProfileModal
        visible={Boolean(profileTarget)}
        userId={profileTarget?.userId}
        initialProfile={profileTarget?.seed}
        onClose={() => setProfileTarget(null)}
      />
    </div>
  );
}
