export { BookReader } from './BookReader';
export type {
    BookReaderHandle,
    BookReaderProps,
    DocumentInfo,
    FlatOutlineItem,
    HighlightColor,
    NormRect,
    OutlineItem,
    ReaderErrorCode,
    ReaderGoTo,
    ReaderHighlight,
    ReaderLabels,
    ReaderSelection,
    ReaderZoom,
    ViewportRect,
} from './types';
export { currentOutlineIndex, flattenOutline } from './outline';
export { MAX_SCALE, MIN_SCALE, clampScale } from './layout';
