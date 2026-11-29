import axios from "axios";
import type { TFunction } from "i18next";
import type { NotebookSource } from "@beyou/types/notebook/notebook";
import { ApiError } from "@beyou/api";
import { call, type Result } from "@beyou/api/notebook/result";
import instance from "../../../../services/axiosConfig";

/**
 * Uploads a PDF with progress. The shared JSON client has no upload progress, and a 60 MB book
 * takes long enough that the person needs to see it move, so this goes through the app's axios
 * instance directly: same base URL, cookies and token refresh, plus `onUploadProgress`.
 *
 * `path` is API-relative: `/notebook/pages/{id}/sources/pdf` for a new book,
 * `/notebook/sources/{id}/file` to attach the file to a source added before files were kept.
 */
export async function uploadBookFile(
    path: string,
    file: File,
    onProgress: (fraction: number) => void,
    t: TFunction,
): Promise<Result<NotebookSource>> {
    return call(async () => {
        const form = new FormData();
        form.append("file", file, file.name);
        try {
            const response = await instance.post<NotebookSource>(path, form, {
                onUploadProgress: (event) => {
                    if (event.total) onProgress(Math.min(1, event.loaded / event.total));
                },
            });
            return { data: response.data };
        } catch (e) {
            if (axios.isAxiosError(e)) throw new ApiError(e.response?.status ?? 0, e.response?.data, e.message);
            throw e;
        }
    }, t);
}
