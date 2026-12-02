import clsx from "clsx";
import type { MouseEvent } from "react";

import { useCardsSelector } from "~/renderer/store";

interface CardsPaginationProps {
  onPageChange?: () => void;
}

export const CardsPagination = ({ onPageChange }: CardsPaginationProps) => {
  const currentPage = useCardsSelector((cards) => cards.currentPage);
  const totalPages = useCardsSelector((cards) => cards.page.totalPages);
  const setCurrentPage = useCardsSelector((cards) => cards.setCurrentPage);

  if (totalPages <= 1) {
    return null;
  }

  const goToPage = (page: number) => {
    setCurrentPage(page);
    onPageChange?.();
  };
  const handlePrevious = () => goToPage(Math.max(1, currentPage - 1));
  const handleNext = () => goToPage(Math.min(totalPages, currentPage + 1));
  const handlePage = (event: MouseEvent<HTMLButtonElement>) =>
    goToPage(Number(event.currentTarget.value));

  return (
    <div className="flex items-center justify-center gap-2">
      <button
        type="button"
        className="btn btn-sm"
        onClick={handlePrevious}
        disabled={currentPage === 1}
      >
        Previous
      </button>

      <div className="flex gap-1">
        {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
          let pageNum: number;
          if (totalPages <= 7) {
            pageNum = i + 1;
          } else if (currentPage <= 4) {
            pageNum = i + 1;
          } else if (currentPage >= totalPages - 3) {
            pageNum = totalPages - 6 + i;
          } else {
            pageNum = currentPage - 3 + i;
          }

          return (
            <button
              type="button"
              key={pageNum}
              value={pageNum}
              className={clsx(
                "btn btn-sm",
                currentPage === pageNum && "btn-primary",
              )}
              onClick={handlePage}
            >
              {pageNum}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="btn btn-sm"
        onClick={handleNext}
        disabled={currentPage === totalPages}
      >
        Next
      </button>
    </div>
  );
};
