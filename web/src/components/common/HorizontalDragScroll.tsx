import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalDragScrollProps {
  children: React.ReactNode;
  className?: string;
  wrapperClassName?: string;
  showArrows?: boolean;
  scrollStep?: number;
  prevTestId?: string;
  nextTestId?: string;
  'data-testid'?: string;
}

export default function HorizontalDragScroll({
  children,
  className = '',
  wrapperClassName = '',
  showArrows = false,
  scrollStep = 240,
  prevTestId,
  nextTestId,
  'data-testid': dataTestId,
}: HorizontalDragScrollProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    didDrag: false,
  });
  const [isDragging, setIsDragging] = useState(false);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !scrollRef.current) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: scrollRef.current.scrollLeft,
      didDrag: false,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active || !scrollRef.current) return;
    const deltaX = e.clientX - dragStateRef.current.startX;
    if (Math.abs(deltaX) > 5) {
      dragStateRef.current.didDrag = true;
    }
    scrollRef.current.scrollLeft = dragStateRef.current.startScrollLeft - deltaX;
  };

  const endDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    // Clear didDrag flag after the click phase completes
    window.setTimeout(() => {
      dragStateRef.current.didDrag = false;
    }, 0);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.didDrag) {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current.didDrag = false;
    }
  };

  const scrollByOffset = (offset: number) => {
    const el = scrollRef.current;
    if (!el) return;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: offset, behavior: 'smooth' });
    } else {
      el.scrollLeft += offset;
    }
  };

  return (
    <div className={`relative group/drag ${wrapperClassName}`}>
      <div
        ref={scrollRef}
        data-testid={dataTestId}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onClickCapture={handleClickCapture}
        className={`overflow-x-auto select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${className}`}
      >
        {children}
      </div>

      {showArrows && (
        <>
          <button
            type="button"
            data-testid={prevTestId}
            aria-label="Scroll left"
            onClick={(e) => {
              e.stopPropagation();
              scrollByOffset(-scrollStep);
            }}
            className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center shadow-md backdrop-blur-xs opacity-90 sm:opacity-0 sm:group-hover/drag:opacity-100 focus:opacity-100 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-testid={nextTestId}
            aria-label="Scroll right"
            onClick={(e) => {
              e.stopPropagation();
              scrollByOffset(scrollStep);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center shadow-md backdrop-blur-xs opacity-90 sm:opacity-0 sm:group-hover/drag:opacity-100 focus:opacity-100 transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
}
