import type { DOMImperativeFactory } from 'expo/dom';

/**
 * What crosses between the reader screen and the reader in its web view (BookReaderDom). Props go
 * in as JSON; callbacks come out as async calls; the handle below goes in as injected script.
 * Kept apart from the DOM component so the screen never imports the web view's module graph.
 */

/** Words the reader shows on its own. `pageAria` keeps a `{{page}}` the web view fills in. */
export type BookReaderStrings = {
  loading: string;
  pageAria: string;
};

type JsonArgs = Parameters<DOMImperativeFactory[string]>;

export interface BookReaderHandle extends DOMImperativeFactory {
  /** Drops the web view's text selection, which also closes the system's selection menu. */
  clearSelection: (...args: JsonArgs) => void;
}
