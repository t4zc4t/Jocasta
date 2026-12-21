import { ChevronLeft, ChevronRight } from "lucide-react";

type PagerProps = {
  page: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
};

// pages a long list in place: ‹ 1–8 of N ›
export default function Pager({ page, size, total, onPage }: PagerProps) {
  const last = Math.max(0, Math.ceil(total / size) - 1);
  const from = total === 0 ? 0 : page * size + 1;
  const to = Math.min(total, (page + 1) * size);
  return (
    <div className="pager">
      <button
        type="button"
        aria-label="Previous page"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft size={14} />
      </button>
      <span>
        {from}–{to} of {total.toLocaleString()}
      </span>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= last}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight size={14} />
      </button>
    </div>
  );
}

// keeps a page number inside the list after a filter shrinks it
export function clampPage(page: number, size: number, total: number) {
  return Math.min(page, Math.max(0, Math.ceil(total / size) - 1));
}
