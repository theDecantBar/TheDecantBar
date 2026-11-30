import { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, Check, AlertCircle } from "lucide-react";

/**
 * Accessible dark-and-gold autocomplete combobox for Indian States & Cities.
 * Supports keyboard navigation (ArrowUp, ArrowDown, Enter, Escape),
 * touch/mouse selection, and custom/manual entry when allowCustom is true.
 */
export default function AddressAutocompleteField({
  inputRef,
  label,
  name,
  value,
  options = [],
  placeholder,
  disabled = false,
  allowCustom = false,
  emptyMessage = "No matching options found",
  error,
  touched,
  onSelect,
  onChangeText,
  onBlur,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const wrapperRef = useRef(null);

  const filteredOptions = useMemo(() => {
    const query = String(value || "").trim().toLowerCase();
    if (!query) return options;
    const startsWith = [];
    const contains = [];
    for (const opt of options) {
      const lower = opt.toLowerCase();
      if (lower.startsWith(query)) startsWith.push(opt);
      else if (lower.includes(query)) contains.push(opt);
    }
    return [...startsWith, ...contains];
  }, [options, value]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [value, options]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectOption = (option) => {
    onSelect(option);
    setIsOpen(false);
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (isOpen && filteredOptions.length > 0) {
        setHighlightedIndex(
          (prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
    } else if (e.key === "Enter" && isOpen) {
      if (filteredOptions.length > 0 && filteredOptions[highlightedIndex]) {
        e.preventDefault();
        handleSelectOption(filteredOptions[highlightedIndex]);
      } else if (allowCustom) {
        setIsOpen(false);
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  const listId = `${name}-autocomplete-list`;

  return (
    <div ref={wrapperRef} className={`relative ${isOpen ? "z-40" : "z-10"}`}>
      <label
        htmlFor={`checkout-${name}`}
        className="block text-xs uppercase tracking-wider text-[#c5c1b9] mb-1.5 font-medium"
      >
        {label} <span className="text-[#c6a15b]">*</span>
      </label>

      <div className="relative">
        <input
          id={`checkout-${name}`}
          ref={inputRef}
          type="text"
          name={name}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen && !disabled}
          aria-controls={listId}
          autoComplete="off"
          disabled={disabled}
          value={value}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onChange={(e) => {
            onChangeText(e.target.value);
            if (!disabled) setIsOpen(true);
          }}
          onBlur={(e) => {
            setIsOpen(false);
            onBlur?.(e);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`rounded-2xl w-full border bg-[#11110f] pl-4 pr-9 py-3 text-xs text-[#f4efe6] placeholder-[#8e8a82] transition focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 ${
            touched && error
              ? "border-[#c89364] ring-1 ring-[#c89364]/25 focus:border-[#d8c08a]"
              : "border-white/15 focus:border-[#c6a15b]"
          }`}
        />
        <ChevronDown
          size={14}
          className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8e8a82] transition-transform ${
            isOpen ? "rotate-180 text-[#c6a15b]" : ""
          }`}
        />

        {isOpen && !disabled && (
          <ul
            id={listId}
            role="listbox"
            className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-56 overflow-y-auto rounded-2xl border border-white/15 bg-[#171715] p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.85)]"
          >
            {filteredOptions.length > 0 ? (
              filteredOptions.map((option, idx) => {
                const isSelected =
                  String(value || "").trim().toLowerCase() ===
                  option.toLowerCase();
                const isHighlighted = idx === highlightedIndex;
                return (
                  <li
                    key={option}
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectOption(option);
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-xs transition-colors ${
                      isHighlighted || isSelected
                        ? "bg-[#c6a15b]/15 text-[#f4efe6]"
                        : "text-[#c5c1b9] hover:bg-white/5 hover:text-[#f4efe6]"
                    }`}
                  >
                    <span className="truncate">{option}</span>
                    {isSelected && (
                      <Check size={13} className="shrink-0 text-[#c6a15b]" />
                    )}
                  </li>
                );
              })
            ) : (
              <li className="px-3 py-2.5 text-[11px] text-[#8e8a82]">
                {emptyMessage}
              </li>
            )}
          </ul>
        )}
      </div>

      {touched && error && (
        <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#d49a6a]">
          <AlertCircle size={12} className="shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
