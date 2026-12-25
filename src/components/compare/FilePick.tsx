"use client";

export function FilePick({ label, onFile }: { label: string; onFile(file: File): void }) {
  return (
    <label className="btn file-pick">
      {label}
      <input type="file" className="sr" accept="video/*,audio/*" onChange={(e) => {
        const file = e.target.files?.[0];
        // Para que elegir otra vez el mismo archivo también avise.
        e.target.value = "";
        if (file) onFile(file);
      }} />
    </label>
  );
}
