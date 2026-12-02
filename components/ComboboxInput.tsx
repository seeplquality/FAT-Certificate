"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, RotateCcw } from "lucide-react";

interface ComboboxInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  standardDefault?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/**
 * Industrial Combobox:
 * - Select from standard dropdown options
 * - Type any custom value directly
 * - Edit auto-populated value
 * - Restore standard default with 1 click
 */
export default function ComboboxInput({
  label,
  value,
  onChange,
  options,
  standardDefault,
  placeholder = "Select or enter value...",
  required = false,
  disabled = false,
  id,
  className = "",
}: ComboboxInputProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const isModifiedFromStandard =
    standardDefault !== undefined && value !== standardDefault;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <div className="flex items-center justify-between gap-2 mb-1">
          <label
            htmlFor={id}
            className="block text-xs font-semibold text-slate-700 uppercase tracking-wide"
          >
            {label}
            {required && <span className="text-rose-600 ml-0.5">*</span>}
          </label>
          {isModifiedFromStandard && !disabled && (
            <button
              type="button"
              onClick={() => onChange(standardDefault)}
              title={`Restore standard default (${standardDefault})`}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#173a66] hover:text-[#0b1f3a] transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Default
            </button>
          )}
        </div>
      )}

      <div className="relative flex">
        <input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#173a66] focus:outline-none focus:ring-2 focus:ring-[#173a66]/15 disabled:bg-slate-100 disabled:text-slate-500 transition"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          tabIndex={-1}
          aria-label="Toggle options"
          className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-700 disabled:opacity-40"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      {open && !disabled && options.length > 0 && (
        <div className="absolute z-30 mt-1 w-full max-h-52 overflow-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {options.map((option) => {
            const selected = option === value;
            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  onChange(option);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 text-sm transition-colors ${
                  selected
                    ? "bg-[#0f2b4c] text-white font-medium"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {option}
              </button>
            );
          })}
          {value.trim() && !options.includes(value) && (
            <div className="border-t border-slate-100 mt-1 pt-1 px-3 py-1 text-[11px] text-slate-500">
              Using custom value: <span className="font-semibold text-slate-800">{value}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
