"use client";
import { createPortal } from "react-dom";
export default function Drawer({ open }: { open: boolean }) {
  if (!open) return null;
  return createPortal(<div className="fixed inset-0 z-50 bg-black/50" />, document.body);
}
