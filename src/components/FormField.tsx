"use client";

import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { AlertCircle } from "lucide-react";

interface BaseFieldProps {
  id: string;
  label: string;
  required?: boolean;
  optionalTag?: boolean;
  hint?: string;
  error?: string;
  charCount?: number;
  maxLength?: number;
  children: ReactNode;
}

export function FieldWrapper({
  id,
  label,
  required,
  optionalTag,
  hint,
  error,
  charCount,
  maxLength,
  children,
}: BaseFieldProps) {
  const showCounter =
    typeof charCount === "number" &&
    typeof maxLength === "number" &&
    (charCount > maxLength * 0.75 || charCount > 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={id}
          className="text-[15px] font-medium leading-snug text-white"
        >
          {label}
          {required ? (
            <span className="ml-1 text-red-400" aria-hidden="true">
              *
            </span>
          ) : optionalTag ? (
            <span className="ml-2 text-xs font-normal text-zinc-400">
              Optional
            </span>
          ) : null}
        </label>
        {showCounter ? (
          <span
            className={`text-xs tabular-nums ${
              charCount! > maxLength! ? "text-red-400" : "text-zinc-500"
            }`}
            aria-hidden="true"
          >
            {charCount}/{maxLength}
          </span>
        ) : null}
      </div>

      {children}

      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-zinc-400">
          {hint}
        </p>
      ) : null}

      {error ? (
        <p
          id={`${id}-error`}
          className="flex items-start gap-1.5 text-xs font-medium leading-relaxed text-red-400"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function buildDescribedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids: string[] = [];
  if (hint && !error) ids.push(`${id}-hint`);
  if (error) ids.push(`${id}-error`);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

const baseControlClasses =
  "w-full rounded-lg border bg-[#2a2a32] px-3.5 py-3 text-white placeholder:text-[#9ca3af] transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60 focus-visible:border-blue-400/80 " +
  "disabled:cursor-not-allowed disabled:opacity-60";

function getBorderClasses(error?: string): string {
  return error
    ? "border-red-400/80 focus-visible:border-red-400 focus-visible:ring-red-400/50"
    : "border-[#3c3c48] hover:border-[#4c4c5c]";
}

interface TextInputFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optionalTag?: boolean;
}

export function TextInputField({
  id,
  label,
  required,
  optionalTag,
  hint,
  error,
  className = "",
  ...rest
}: TextInputFieldProps) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      optionalTag={optionalTag}
      hint={hint}
      error={error}
    >
      <input
        id={id}
        required={required}
        aria-invalid={error ? "true" : "false"}
        aria-describedby={buildDescribedBy(id, hint, error)}
        className={`${baseControlClasses} min-h-[48px] ${getBorderClasses(error)} ${className}`}
        {...rest}
      />
    </FieldWrapper>
  );
}

interface TextareaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optionalTag?: boolean;
  charCount?: number;
}

export function TextareaField({
  id,
  label,
  required,
  optionalTag,
  hint,
  error,
  charCount,
  maxLength,
  rows = 3,
  className = "",
  ...rest
}: TextareaFieldProps) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      optionalTag={optionalTag}
      hint={hint}
      error={error}
      charCount={charCount}
      maxLength={maxLength}
    >
      <textarea
        id={id}
        rows={rows}
        required={required}
        maxLength={maxLength}
        aria-invalid={error ? "true" : "false"}
        aria-describedby={buildDescribedBy(id, hint, error)}
        className={`${baseControlClasses} min-h-[96px] resize-y leading-relaxed ${getBorderClasses(error)} ${className}`}
        {...rest}
      />
    </FieldWrapper>
  );
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  id: string;
  label: string;
  placeholder: string;
  options: readonly string[];
  hint?: string;
  error?: string;
  optionalTag?: boolean;
}

export function SelectField({
  id,
  label,
  placeholder,
  options,
  required,
  optionalTag,
  hint,
  error,
  className = "",
  ...rest
}: SelectFieldProps) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      optionalTag={optionalTag}
      hint={hint}
      error={error}
    >
      <select
        id={id}
        required={required}
        aria-invalid={error ? "true" : "false"}
        aria-describedby={buildDescribedBy(id, hint, error)}
        className={`${baseControlClasses} dark-select min-h-[48px] cursor-pointer ${getBorderClasses(error)} ${className}`}
        {...rest}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}
