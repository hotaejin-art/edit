import { join } from "node:path";

export const ROOT_DIR = process.cwd();
export const DATA_DIR = join(ROOT_DIR, "data");
export const PROJECTS_DIR = join(DATA_DIR, "projects");
export const UPLOADS_DIR = join(DATA_DIR, "uploads");
export const OUTPUTS_DIR = join(DATA_DIR, "outputs");
export const JOBS_DIR = join(DATA_DIR, "jobs");
export const PUBLIC_DIR = join(ROOT_DIR, "public");
export const PORT = Number(process.env.PORT ?? 3000);

