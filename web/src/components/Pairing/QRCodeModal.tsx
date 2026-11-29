import React, { useState } from 'react';
import { ServerInfo } from '../../types/workspace';
import { X, Smartphone, Copy, Check } from 'lucide-react';

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  serverInfo: ServerInfo | null;
}

export const QRCodeModal: React.FC<QRCodeModalProps> = ({
  isOpen,
  onClose,
  serverInfo,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !serverInfo) return null;

  // The connection URL for mobile
  const host = serverInfo.lanIp || window.location.hostname;
  const mobileUrl = `http://${host}:${serverInfo.port}/?token=${encodeURIComponent(
    serverInfo.token
  )}`;

  // SVG QR Code generator URL using public standard API or server QR endpoint
  const qrEndpoint = `/api/pairing/qr?url=${encodeURIComponent(mobileUrl)}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(mobileUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-workspace-surface border border-workspace-border rounded-xl shadow-2xl p-6 flex flex-col items-center text-center"
      >
        <div className="flex items-center justify-between w-full mb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-workspace-text">
            <Smartphone className="w-4 h-4 text-emerald-400" />
            <span>Connect Android / Mobile</span>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-500 hover:text-zinc-300 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-workspace-muted mb-4">
          Scan this QR code with your Android camera on the same Wi-Fi / Tailscale network:
        </p>

        {/* QR Code */}
        <div className="p-3 bg-white rounded-lg shadow-inner mb-4">
          <img
            src={qrEndpoint}
            alt="Pairing QR Code"
            className="w-48 h-48 object-contain"
            onError={(e) => {
              // Fallback to quickchart QR if local endpoint is loading
              (e.target as HTMLImageElement).src = `https://quickchart.io/qr?text=${encodeURIComponent(
                mobileUrl
              )}&size=200`;
            }}
          />
        </div>

        {/* Copy URL */}
        <div className="w-full flex items-center gap-1 bg-workspace-bg border border-workspace-border rounded-lg p-1.5 px-2 mb-3 text-xs">
          <span className="truncate text-zinc-400 font-mono text-[11px] flex-1 text-left">
            {mobileUrl}
          </span>
          <button
            onClick={handleCopy}
            className="p-1 hover:bg-workspace-surface rounded text-zinc-400 hover:text-zinc-200"
            title="Copy URL"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="text-[11px] text-zinc-500 leading-relaxed text-left w-full border-t border-workspace-border pt-3">
          <strong>Tip for Android:</strong> Open in Chrome/Firefox, tap menu (⋮) and select <span className="text-emerald-400">"Add to Home screen"</span> to use it as a standalone app!
        </div>
      </div>
    </div>
  );
};
