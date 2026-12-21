import { ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export type PickerOption = { value: string; label: string; note?: string };

type PickerProps = {
  label: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
};

// a searchable dropdown with keyboard support, in place of the browser's own
export default function Picker({ label, value, options, onChange }: PickerProps) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t)) : options;
  }, [options, term]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (option: PickerOption | undefined) => {
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    setTerm("");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(shown[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const current = options.find((o) => o.value === value);

  return (
    <div className="picker" ref={box} onKeyDown={onKey}>
      <button
        type="button"
        className="picker-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => {
          setOpen((o) => !o);
          setActive(0);
        }}
      >
        <span>{current?.label ?? label}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="picker-panel">
          <label className="picker-search">
            <Search size={13} />
            <input
              autoFocus
              value={term}
              placeholder="Search"
              onChange={(e) => {
                setTerm(e.target.value);
                setActive(0);
              }}
            />
          </label>
          <ul role="listbox" ref={list}>
            {shown.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                className={i === active ? "is-active" : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
              >
                <span>{o.label}</span>
                {o.note && <span className="picker-note">{o.note}</span>}
              </li>
            ))}
            {shown.length === 0 && <li className="picker-none">No match</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
