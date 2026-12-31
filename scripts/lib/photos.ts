/** The image files: in Blob Storage, and copied to photos-web/ (gitignored) by `npm run backup`. */
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BlobServiceClient, type ContainerClient } from '@azure/storage-blob';
import type { OwnerProfile } from './schema';

/** The API makes one file of each width (api/src/Api). */
const WIDTHS = [480, 1024, 1600];

const folder = join(import.meta.dirname, '../../photos-web');

export const photoContainer = (connection: string) => BlobServiceClient.fromConnectionString(connection).getContainerClient('photos');

/** Every file a person's photos should have. */
export const photoFiles = (photos: OwnerProfile['photos'], userId: string) =>
  photos.flatMap(({ id }) => WIDTHS.map((w) => ({ blob: `${userId}/${id}-${w}.webp`, path: join(folder, `${id}-${w}.webp`) })));

export type PhotoFile = ReturnType<typeof photoFiles>[number];

/** The size of each file in storage, by name. */
export async function blobSizes(container: ContainerClient): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  if (await container.exists()) for await (const b of container.listBlobsFlat()) sizes.set(b.name, b.properties.contentLength ?? 0);
  return sizes;
}

/** The size of the local copy, if there is one. */
export const localSize = (path: string) => (existsSync(path) ? statSync(path).size : undefined);

/** Copies files that aren't here yet, or only partly. Returns how many, and any that storage doesn't have. */
export async function downloadPhotos(container: ContainerClient, files: PhotoFile[]): Promise<{ copied: number; missing: string[] }> {
  mkdirSync(folder, { recursive: true });
  const sizes = await blobSizes(container);
  const wanted = files.filter((f) => sizes.has(f.blob) && sizes.get(f.blob) !== localSize(f.path));
  await eachOf(wanted, 12, async ({ blob, path }) => void (await container.getBlobClient(blob).downloadToFile(path)));
  return { copied: wanted.length, missing: files.filter((f) => !sizes.has(f.blob)).map((f) => f.blob) };
}

export async function eachOf<T>(items: T[], atOnce: number, work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}
