import { useState } from "react";

export function TextField({ label, value, onChange, ...input }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string; autoComplete?: string;
}) {
  return (
    <label className="block text-sm font-medium text-gray-700 lg:col-span-6">
      {label}
      <input className="form-control mt-1" value={value} onChange={(event) => onChange(event.target.value)} {...input} />
    </label>
  );
}

export function PasswordField({ label, value, placeholder, onChange }: {
  label: string; value: string; placeholder: string; onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="text-sm font-medium text-gray-700 lg:col-span-6">
      <label htmlFor="user-password">{label}</label>
      <div className="relative mt-1">
        <input
          id="user-password"
          className="form-control pr-20"
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
        />
        <button
          type="button"
          aria-label={visible ? "Nascondi password" : "Mostra password"}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#1D4E35] hover:underline"
          onClick={() => setVisible(!visible)}
        >
          {visible ? "Nascondi" : "Mostra"}
        </button>
      </div>
      {isPasswordTooShort(value) ? <p className="mt-1 text-xs font-normal text-red-600">Servono almeno 8 caratteri.</p> : null}
    </div>
  );
}

export function isPasswordTooShort(password: string): boolean {
  return password.length > 0 && password.length < 8;
}
