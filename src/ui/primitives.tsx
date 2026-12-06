"use client";

import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { Icon } from "./icons";

export function Dialog({ title, children, onClose, locked = false }: { title: string; children: ReactNode; onClose: () => void; locked?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => { dialog?.close(); if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); };
  }, []);
  return <dialog className="fl-dialog" ref={ref} aria-labelledby={id} onCancel={event => { event.preventDefault(); if (!locked) onClose(); }}>
    <div className="fl-dialog-head"><h2 id={id}>{title}</h2><button type="button" className="fl-icon-btn" onClick={onClose} disabled={locked} aria-label="Close dialog"><Icon name="close"/></button></div>
    {children}
  </dialog>;
}

export function Field({ label, hint, error, ...input }: { label: string; hint?: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="fl-field"><label htmlFor={id}>{label}</label>
    <input {...input} id={id} aria-invalid={!!error} aria-describedby={error || hint ? id + "-hint" : undefined}/>
    {(error || hint) && <p id={id + "-hint"} className={error ? "fl-error" : "fl-muted"}>{error || hint}</p>}
  </div>;
}

export function SelectField({label, children, ...input}: {label:string} & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <div className="fl-field"><label htmlFor={id}>{label}</label><select {...input} id={id}>{children}</select></div>;
}

export function Action({children, onClick, secondary = false, disabled = false, type = "button"}: {children: ReactNode; onClick?: () => void; secondary?: boolean; disabled?: boolean; type?: "button" | "submit"}) {
  return <button type={type} disabled={disabled} onClick={onClick} className={secondary ? "fl-action fl-action-secondary" : "fl-action"}>{children}</button>;
}

export function Pair({label, value}: {label:string;value:string}) {
  return <div className="fl-pair"><dt>{label}</dt><dd>{value}</dd></div>;
}
