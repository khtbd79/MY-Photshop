import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';

interface CloseConfirmModalProps {
  fileName: string;
  onYes: () => void;
  onNo: () => void;
  onCancel: () => void;
}

export const CloseConfirmModal: React.FC<CloseConfirmModalProps> = ({
  fileName,
  onYes,
  onNo,
  onCancel,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onYes();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel, onYes]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 select-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-confirm-title"
        className="w-[380px] bg-[#f0f0f0] text-[#1a1a1a] border border-[#707070] shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden"
      >
        {/* Classic Windows / Photoshop title bar */}
        <div
          id="close-confirm-title"
          className="h-8 px-3 bg-white border-b border-[#e2e2e2] flex items-center text-[12px] font-normal text-[#1e1e1e]"
        >
          MY PHOTOSHOP
        </div>

        {/* Message body */}
        <div className="px-5 pt-5 pb-4 flex items-start gap-3.5">
          <div className="shrink-0 pt-0.5">
            <AlertTriangle className="w-8 h-8 text-[#d97706] fill-[#facc15]" strokeWidth={1.6} />
          </div>
          <p className="text-[12.5px] leading-[1.45] text-[#1e1e1e]">
            Save changes to the MY PHOTOSHOP document “{fileName}” before closing?
          </p>
        </div>

        {/* Classic Yes / No / Cancel action buttons */}
        <div className="px-5 pb-4 pt-1 flex items-center justify-center gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={onYes}
            className="min-w-[78px] px-3 py-1 text-[12px] font-normal text-[#1a1a1a] bg-[#e1e1e1] border-2 border-[#0078d7] hover:bg-[#e5f1fb] focus:outline-none cursor-pointer"
          >
            Yes
          </button>
          <button
            type="button"
            onClick={onNo}
            className="min-w-[78px] px-3 py-1 text-[12px] font-normal text-[#1a1a1a] bg-[#e1e1e1] border border-[#adadad] hover:bg-[#e5f1fb] hover:border-[#0078d7] focus:outline-none cursor-pointer"
          >
            No
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-w-[78px] px-3 py-1 text-[12px] font-normal text-[#1a1a1a] bg-[#e1e1e1] border border-[#adadad] hover:bg-[#e5f1fb] hover:border-[#0078d7] focus:outline-none cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
