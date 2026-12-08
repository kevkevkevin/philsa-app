"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ImagePlus } from "lucide-react";
import { imageMimeTypes, imageUploadLimit } from "@/lib/image-upload";

export function ImageUploadForm({ label, action, success, previewClass, help, upload }: {
  label: string; action: string; success: string; previewClass: string; help?: string; upload: (file: File) => Promise<void>;
}) {
  const [selection, setSelection] = useState<{ file: File; url: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const preview = selection?.url;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || pending) return;
    const form = event.currentTarget;
    setPending(true);
    setError("");
    try {
      await upload(selection.file);
      form.reset();
      setSelection(undefined);
      setMessage(success);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The image couldn’t be uploaded."); }
    finally { setPending(false); }
  }

  return <form className="dialog-stack" onSubmit={submit}>
    {help && <p>{help}</p>}
    <label>{label} <small>JPEG, PNG or WebP · 4 MB max</small>
      <input type="file" accept={imageMimeTypes.join(",")} disabled={pending} onChange={(event) => {
        const file = event.target.files?.[0];
        setMessage("");
        setError("");
        setSelection(undefined);
        if (!file) return;
        if (!file.size || file.size > imageUploadLimit || !imageMimeTypes.some((type) => type === file.type)) {
          setError("Choose a JPEG, PNG or WebP image up to 4 MB.");
          return;
        }
        setSelection({ file, url: URL.createObjectURL(file) });
      }} />
    </label>
    {preview && <img className={previewClass} src={preview} alt={`${label} preview`} onError={() => {
      setSelection(undefined); setError("This image couldn’t be opened. Choose another image.");
    }} />}
    <button className="button button-primary" disabled={!selection || pending}><ImagePlus size={17} /> {pending ? "Uploading…" : action}</button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </form>;
}
