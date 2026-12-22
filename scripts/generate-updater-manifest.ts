import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface UpdaterPlatformEntry {
  signature: string;
  url: string;
}

export interface UpdaterManifest {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, UpdaterPlatformEntry>;
}

export interface BuildUpdaterManifestInput {
  tag: string;
  signature: string;
  installerFileName: string;
  repo: string;
  notes?: string;
  pubDate?: string;
  platform?: string;
}

export function normalizeManifestVersion(tag: string): string {
  const cleaned = tag.trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(cleaned)) {
    throw new Error(`Invalid release version/tag for updater manifest: "${tag}"`);
  }
  return cleaned;
}

/**
 * GitHub Releases replaces spaces in uploaded asset filenames with dots
 * (e.g. `PoE2 Pricecheck_1.6.1_x64-setup.exe` -> `PoE2.Pricecheck_1.6.1_x64-setup.exe`).
 */
export function normalizeGithubReleaseAssetName(fileName: string): string {
  const base = basename(fileName.trim());
  if (!base) {
    throw new Error('Installer file name must not be empty.');
  }
  return base.replace(/\s+/g, '.');
}

export function buildReleaseAssetUrl(repo: string, tag: string, installerFileName: string): string {
  const cleanRepo = repo.trim().replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
    throw new Error(`Invalid GitHub repository slug: "${repo}"`);
  }
  const cleanTag = tag.trim();
  if (!cleanTag) {
    throw new Error('Release tag must not be empty.');
  }
  const assetName = normalizeGithubReleaseAssetName(installerFileName);
  const encodedRepo = cleanRepo
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `https://github.com/${encodedRepo}/releases/download/${encodeURIComponent(cleanTag)}/${encodeURIComponent(assetName)}`;
}

export function buildUpdaterManifest(input: BuildUpdaterManifestInput): UpdaterManifest {
  const version = normalizeManifestVersion(input.tag);
  const signature = input.signature.trim();
  if (!signature) {
    throw new Error('Updater signature (.sig content) must not be empty.');
  }
  const pubDate = input.pubDate?.trim() || new Date().toISOString();
  if (!Number.isFinite(Date.parse(pubDate))) {
    throw new Error(`Invalid pub_date ISO timestamp: "${pubDate}"`);
  }
  const platformKey = input.platform?.trim() || 'windows-x86_64';
  const url = buildReleaseAssetUrl(input.repo, input.tag, input.installerFileName);

  return {
    version,
    notes: (input.notes ?? '').trim(),
    pub_date: pubDate,
    platforms: {
      [platformKey]: {
        signature,
        url,
      },
    },
  };
}

export function validateUpdaterManifest(
  raw: unknown,
): { ok: true; manifest: UpdaterManifest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Manifest must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj['version'] !== 'string' || obj['version'].trim().length === 0) {
    return { ok: false, error: 'Missing or invalid "version" field.' };
  }
  if (typeof obj['notes'] !== 'string') {
    return { ok: false, error: 'Missing or invalid "notes" field.' };
  }
  if (typeof obj['pub_date'] !== 'string' || !Number.isFinite(Date.parse(obj['pub_date']))) {
    return { ok: false, error: 'Missing or invalid "pub_date" ISO timestamp.' };
  }
  const platforms = obj['platforms'];
  if (!platforms || typeof platforms !== 'object' || Array.isArray(platforms)) {
    return { ok: false, error: 'Missing or invalid "platforms" map.' };
  }
  const winEntry = (platforms as Record<string, unknown>)['windows-x86_64'];
  if (!winEntry || typeof winEntry !== 'object' || Array.isArray(winEntry)) {
    return { ok: false, error: 'Missing "platforms.windows-x86_64" entry.' };
  }
  const winObj = winEntry as Record<string, unknown>;
  if (typeof winObj['signature'] !== 'string' || winObj['signature'].trim().length === 0) {
    return { ok: false, error: 'Missing or empty "platforms.windows-x86_64.signature".' };
  }
  if (typeof winObj['url'] !== 'string' || !/^https?:\/\//.test(winObj['url'])) {
    return { ok: false, error: 'Missing or invalid "platforms.windows-x86_64.url".' };
  }

  return {
    ok: true,
    manifest: raw as UpdaterManifest,
  };
}

interface CliArgs {
  tag: string;
  sigPath: string;
  installerName?: string;
  notesFile?: string;
  repo: string;
  outPath?: string;
  pubDate?: string;
}

function parseCliArgs(argv: string[]): CliArgs {
  let tag = '';
  let sigPath = '';
  let installerName: string | undefined;
  let notesFile: string | undefined;
  let repo = process.env['GITHUB_REPOSITORY']?.trim() || 'kariamoss/poe2-pricecheck';
  let outPath: string | undefined;
  let pubDate: string | undefined;

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i]!;
    const next = argv[i + 1];
    if (arg === '--tag' && next !== undefined) {
      tag = argv[++i]!;
    } else if (arg === '--sig' && next !== undefined) {
      sigPath = argv[++i]!;
    } else if (arg === '--installer' && next !== undefined) {
      installerName = argv[++i]!;
    } else if (arg === '--notes-file' && next !== undefined) {
      notesFile = argv[++i]!;
    } else if (arg === '--repo' && next !== undefined) {
      repo = argv[++i]!;
    } else if (arg === '--out' && next !== undefined) {
      outPath = argv[++i]!;
    } else if (arg === '--pub-date' && next !== undefined) {
      pubDate = argv[++i]!;
    }
  }

  if (!tag) {
    throw new Error('Missing required argument --tag <vX.Y.Z>');
  }
  if (!sigPath) {
    throw new Error('Missing required argument --sig <path-to-.exe.sig>');
  }

  return {
    tag,
    sigPath,
    ...(installerName !== undefined ? { installerName } : {}),
    ...(notesFile !== undefined ? { notesFile } : {}),
    repo,
    ...(outPath !== undefined ? { outPath } : {}),
    ...(pubDate !== undefined ? { pubDate } : {}),
  };
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv);
  const absSigPath = resolve(process.cwd(), args.sigPath);
  const signature = (await readFile(absSigPath, 'utf8')).trim();

  const inferredInstaller = basename(absSigPath).replace(/\.sig$/i, '');
  const installerFileName = args.installerName?.trim() || inferredInstaller;

  let notes = '';
  if (args.notesFile) {
    notes = await readFile(resolve(process.cwd(), args.notesFile), 'utf8');
  }

  const manifest = buildUpdaterManifest({
    tag: args.tag,
    signature,
    installerFileName,
    repo: args.repo,
    notes,
    ...(args.pubDate ? { pubDate: args.pubDate } : {}),
  });

  const validation = validateUpdaterManifest(manifest);
  if (!validation.ok) {
    throw new Error(`Generated manifest failed validation: ${validation.error}`);
  }

  const targetOut = args.outPath
    ? resolve(process.cwd(), args.outPath)
    : join(dirname(absSigPath), 'latest.json');

  await writeFile(targetOut, `${JSON.stringify(validation.manifest, null, 2)}\n`, 'utf8');
  console.log(
    `Generated updater manifest: ${targetOut} (version=${manifest.version}, url=${manifest.platforms['windows-x86_64']?.url})`,
  );
}

const isMainModule =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  main().catch((err) => {
    console.error('generate-updater-manifest failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
