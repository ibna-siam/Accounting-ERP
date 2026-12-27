"use client";

import * as React from "react";

interface FieldWrapperProps {
  label?: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

function FieldWrapper({ label, htmlFor, hint, error, required, children }: FieldWrapperProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={htmlFor} className="text-xs font-medium text-[var(--text-primary)]">
          {label}
          {required && <span className="ml-0.5 text-[var(--status-danger)]">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs text-[var(--status-danger)]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

const INPUT_BASE =
  "w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] focus:border-[var(--brand-primary)] disabled:opacity-50";

export interface TextInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function TextInput({ label, hint, error, required, className = "", id, ...props }: TextInputProps) {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  return (
    <FieldWrapper label={label} htmlFor={inputId} hint={hint} error={error} required={required}>
      <input id={inputId} required={required} className={`${INPUT_BASE} ${className}`} {...props} />
    </FieldWrapper>
  );
}

export function NumberInput({ className = "", ...props }: TextInputProps) {
  return <TextInput type="number" className={`tabular-nums text-right ${className}`} {...props} />;
}

export function DateInput({ className = "", ...props }: TextInputProps) {
  return <TextInput type="date" className={`tabular-nums ${className}`} {...props} />;
}

export interface CurrencyInputProps extends Omit<TextInputProps, "type"> {
  currencySymbol?: string;
}

export function CurrencyInput({
  currencySymbol = "$",
  label,
  hint,
  error,
  required,
  className = "",
  id,
  ...props
}: CurrencyInputProps) {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  return (
    <FieldWrapper label={label} htmlFor={inputId} hint={hint} error={error} required={required}>
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 text-sm font-medium text-[var(--text-muted)]">
          {currencySymbol}
        </span>
        <input
          id={inputId}
          type="number"
          step="0.01"
          required={required}
          className={`${INPUT_BASE} pl-7 text-right tabular-nums font-mono ${className}`}
          {...props}
        />
      </div>
    </FieldWrapper>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options: SelectOption[];
}

export function Select({ label, hint, error, required, options, className = "", id, ...props }: SelectProps) {
  const autoId = React.useId();
  const selectId = id ?? autoId;
  return (
    <FieldWrapper label={label} htmlFor={selectId} hint={hint} error={error} required={required}>
      <select id={selectId} required={required} className={`${INPUT_BASE} cursor-pointer ${className}`} {...props}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}

export interface ComboboxProps {
  label?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
}

export function Combobox({ label, options, value, onChange, placeholder = "Search...", hint }: ComboboxProps) {
  const id = React.useId();
  const listId = `${id}-list`;
  const [query, setQuery] = React.useState(() => options.find((o) => o.value === value)?.label ?? "");

  return (
    <FieldWrapper label={label} htmlFor={id} hint={hint}>
      <input
        id={id}
        list={listId}
        value={query}
        placeholder={placeholder}
        className={INPUT_BASE}
        onChange={(e) => {
          const val = e.target.value;
          setQuery(val);
          const match = options.find((o) => o.label === val || o.value === val);
          if (match) onChange(match.value);
        }}
      />
      <datalist id={listId}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.label} />
        ))}
      </datalist>
    </FieldWrapper>
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Textarea({ label, hint, error, required, className = "", id, ...props }: TextareaProps) {
  const autoId = React.useId();
  const areaId = id ?? autoId;
  return (
    <FieldWrapper label={label} htmlFor={areaId} hint={hint} error={error} required={required}>
      <textarea id={areaId} required={required} className={`${INPUT_BASE} min-h-[84px] ${className}`} {...props} />
    </FieldWrapper>
  );
}

export interface CheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

export function Checkbox({ label, id, className = "", ...props }: CheckboxProps) {
  const autoId = React.useId();
  const checkId = id ?? autoId;
  return (
    <label htmlFor={checkId} className={`inline-flex items-center gap-2 text-sm text-[var(--text-primary)] cursor-pointer ${className}`}>
      <input
        id={checkId}
        type="checkbox"
        className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--brand-primary)]"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}

export function RadioGroup({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-xs font-medium text-[var(--text-primary)] mb-1">{label}</legend>
      <div className="flex flex-wrap gap-4">
        {options.map((opt) => (
          <label key={opt.value} className="inline-flex items-center gap-2 text-sm text-[var(--text-primary)] cursor-pointer">
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              className="h-4 w-4 accent-[var(--brand-primary)]"
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
      <div className="mb-4 border-b border-[var(--border-subtle)] pb-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}
