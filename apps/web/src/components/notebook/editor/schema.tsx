import { BlockNoteSchema, createCodeBlockSpec, defaultBlockSpecs } from "@blocknote/core";
import { useState } from "react";
import { createReactBlockSpec, useEditorSelectionChange } from "@blocknote/react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen } from "lucide-react";
import { BOARD_BLOCK_TYPE } from "@beyou/types/notebook/notebook";
import { DIAGRAM_BLOCK_TYPE } from "@beyou/types/notebook/diagram";
import { BOOK_QUOTE_BLOCK } from "@beyou/types/notebook/book";
import { CODE_LANGUAGES, serializeDiagram } from "@beyou/state";
import BoardBlock from "../board/BoardBlock";
import DiagramBlock from "../diagram/DiagramBlock";
import FlashcardsBlock from "./FlashcardsBlock";
import { useNotebookPageContext } from "./NotebookPageContext";
import { bookHref } from "../study/book/bookLinks";
import { useBookOpener } from "../study/book/BookOpenerContext";

/** Renders the page's board where the block sits. The board itself belongs to the page. */
const RoadmapBoardSpec = createReactBlockSpec(
    { type: BOARD_BLOCK_TYPE, propSchema: {}, content: "none" },
    {
        render: function RoadmapBoardRender() {
            const { pageId } = useNotebookPageContext();
            return <BoardBlock pageId={pageId} />;
        },
    }
);

/** The page's flashcards, written and drafted where the block sits. */
const FlashcardsSpec = createReactBlockSpec(
    { type: "flashcards", propSchema: {}, content: "none" },
    {
        render: function FlashcardsRender() {
            const { pageId, cardsTotal } = useNotebookPageContext();
            return <FlashcardsBlock pageId={pageId} cardsTotal={cardsTotal} />;
        },
    }
);

/**
 * A diagram the AI drew (or the person edited), stored in the block as its spec. Changes go
 * through updateBlock, so they are part of the document and autosave writes them. Registered here
 * AND in both mobile schemas: a document holding a block type its schema does not know breaks.
 */
const DiagramSpecBlock = createReactBlockSpec(
    { type: DIAGRAM_BLOCK_TYPE, propSchema: { spec: { default: "" } }, content: "none" },
    {
        render: function DiagramRender({ block, editor }) {
            const { pageId } = useNotebookPageContext();
            const [selected, setSelected] = useState(false);
            useEditorSelectionChange(() => {
                const inSelection = editor.getSelection()?.blocks.some((b) => b.id === block.id) ?? false;
                setSelected(inSelection || editor.getTextCursorPosition().block.id === block.id);
            }, editor);
            return (
                <DiagramBlock
                    pageId={pageId}
                    specProp={block.props.spec}
                    selected={selected}
                    onChange={(next) => editor.updateBlock(block, { props: { spec: serializeDiagram(next) } })}
                />
            );
        },
    }
);

const QUOTE_COLORS = new Set(["YELLOW", "GREEN", "BLUE", "PINK"]);

/**
 * A passage quoted from a book in the sources: the text as inline content (editable, searchable on
 * the server), a left border in the highlight colour, and "{book} · p. N" linking to the reader at
 * that page (in the study room, the open reader jumps there). Same propSchema as the server's
 * MarkdownBlocks and both mobile schemas.
 */
const BookQuoteSpec = createReactBlockSpec(
    {
        type: BOOK_QUOTE_BLOCK,
        propSchema: {
            sourceId: { default: "" },
            pageNumber: { default: 0 },
            color: { default: "YELLOW" },
            bookTitle: { default: "" },
        },
        content: "inline",
    },
    {
        render: function BookQuoteRender({ block, contentRef }) {
            const { pageId } = useNotebookPageContext();
            const { t } = useTranslation();
            const navigate = useNavigate();
            // Inside the study room the reader is right there: move it instead of reloading the route.
            const opener = useBookOpener();
            const { sourceId, pageNumber, bookTitle } = block.props;
            const color = QUOTE_COLORS.has(block.props.color) ? block.props.color : "YELLOW";
            const href = sourceId && pageNumber > 0 ? bookHref(pageId, sourceId, pageNumber) : null;
            return (
                <figure className="book-quote" data-color={color} data-testid="book-quote-block">
                    <blockquote ref={contentRef} className="book-quote-text" />
                    {href && (
                        <figcaption contentEditable={false} className="book-quote-cite">
                            <a href={href} data-testid="book-quote-link"
                                onClick={(event) => {
                                    event.preventDefault();
                                    if (opener?.canOpen(sourceId)) {
                                        const text = Array.isArray(block.content)
                                            ? block.content.map((part) => ("text" in part ? part.text : "")).join("")
                                            : "";
                                        opener.open({ sourceId, page: pageNumber, flashText: text });
                                    } else {
                                        navigate(href);
                                    }
                                }}>
                                <BookOpen size={13} aria-hidden="true" />
                                {t("NotebookBookQuoteFrom", { title: bookTitle || t("NotebookBookUntitled"), page: pageNumber })}
                            </a>
                        </figcaption>
                    )}
                </figure>
            );
        },
    }
);

// Audio, video and file blocks are left out: they need an upload backend the notebook does not
// have, and a block that offers an upload and then fails is worse than no block. Images stay,
// embedded by link.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { audio, video, file, ...kept } = defaultBlockSpecs;

export const notebookSchema = BlockNoteSchema.create({
    blockSpecs: {
        ...kept,
        // A language picker on every code block, over the list in @beyou/state's codeLanguages.ts.
        codeBlock: createCodeBlockSpec({ supportedLanguages: CODE_LANGUAGES, defaultLanguage: "text" }),
        [BOARD_BLOCK_TYPE]: RoadmapBoardSpec(),
        flashcards: FlashcardsSpec(),
        [DIAGRAM_BLOCK_TYPE]: DiagramSpecBlock(),
        [BOOK_QUOTE_BLOCK]: BookQuoteSpec(),
    },
});

export type NotebookEditor = typeof notebookSchema.BlockNoteEditor;
export type NotebookBlock = typeof notebookSchema.Block;
