"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { Building2, Clock, X } from "lucide-react";
import { filterClientSuggestions } from "@/lib/clients";
import { FieldWrapper } from "./FormField";

interface ClientAutocompleteProps {
  id: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  onBlur: () => void;
  inputRef?: (element: HTMLInputElement | null) => void;
  savedClients: string[];
  onRemoveClient: (name: string) => void;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
}

export function ClientAutocomplete({
  id,
  label,
  value,
  onChange,
  onBlur,
  inputRef,
  savedClients,
  onRemoveClient,
  required,
  maxLength = 150,
  placeholder = "Enter client name",
  disabled = false,
  error,
}: ClientAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const suggestions = useMemo(
    () => filterClientSuggestions(savedClients, value, 8),
    [savedClients, value],
  );

  // Hide dropdown if the only match is already the exact value typed
  const hasVisibleDropdown =
    isOpen &&
    !disabled &&
    suggestions.length > 0 &&
    !(
      suggestions.length === 1 &&
      suggestions[0].toLowerCase() === value.trim().toLowerCase()
    );

  useEffect(() => {
    setActiveIndex(-1);
  }, [value, savedClients.length]);

  useEffect(() => {
    if (!hasVisibleDropdown) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [hasVisibleDropdown]);

  const selectClient = (name: string) => {
    onChange(name);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!hasVisibleDropdown) {
      if (event.key === "ArrowDown" && suggestions.length > 0) {
        setIsOpen(true);
        setActiveIndex(0);
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      selectClient(suggestions[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      setActiveIndex(-1);
    }
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    // Keep dropdown interactive when tapping a suggestion or remove button
    if (containerRef.current?.contains(event.relatedTarget as Node)) {
      return;
    }
    setIsOpen(false);
    setActiveIndex(-1);
    onBlur();
  };

  const hintText =
    savedClients.length > 0
      ? `${savedClients.length} saved client${savedClients.length === 1 ? "" : "s"} in your contacts book — type to search.`
      : undefined;

  const describedByIds: string[] = [];
  if (hintText && !error) describedByIds.push(`${id}-hint`);
  if (error) describedByIds.push(`${id}-error`);

  const activeOptionId =
    hasVisibleDropdown && activeIndex >= 0
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      hint={hintText}
      error={error}
    >
      <div ref={containerRef} className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={hasVisibleDropdown}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={describedByIds.length > 0 ? describedByIds.join(" ") : undefined}
          required={required}
          maxLength={maxLength}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="next"
          disabled={disabled}
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            onChange(event.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          className={`min-h-[48px] w-full rounded-lg border bg-[#2a2a32] px-3.5 py-3 text-white placeholder:text-[#9ca3af] transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
            error
              ? "border-red-400/80 focus-visible:border-red-400 focus-visible:ring-red-400/50"
              : "border-[#3c3c48] hover:border-[#4c4c5c] focus-visible:border-blue-400/80 focus-visible:ring-blue-400/60"
          }`}
        />

        {hasVisibleDropdown ? (
          <div className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-[#3c3c49] bg-[#1f1f26] shadow-2xl shadow-black/70">
            <div className="flex items-center gap-1.5 border-b border-[#2e2e38] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>{value.trim() ? "Matching clients" : "Saved clients"}</span>
            </div>
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Saved client names"
              className="max-h-72 overflow-y-auto p-1.5"
            >
              {suggestions.map((clientName, index) => {
                const isActive = index === activeIndex;
                return (
                  <li
                    key={clientName.toLowerCase()}
                    id={`${listboxId}-opt-${index}`}
                    role="option"
                    aria-selected={isActive}
                    className={`flex min-h-[44px] items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors ${
                      isActive
                        ? "bg-blue-500/20 text-white"
                        : "text-zinc-100 hover:bg-[#2c2c37]"
                    }`}
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        selectClient(clientName);
                      }}
                      onClick={() => selectClient(clientName)}
                      className="flex min-h-[36px] min-w-0 flex-1 items-center gap-2.5 text-left text-sm font-medium focus:outline-none"
                    >
                      <Building2
                        className="h-4 w-4 shrink-0 text-zinc-400"
                        aria-hidden="true"
                      />
                      <span className="truncate">{clientName}</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={`Remove ${clientName} from saved clients`}
                      title="Remove from saved clients"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        onRemoveClient(clientName);
                      }}
                      onClick={() => onRemoveClient(clientName)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-red-500/20 hover:text-red-300 focus:outline-none"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </FieldWrapper>
  );
}
