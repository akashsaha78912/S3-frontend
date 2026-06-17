import { type ChangeEvent, type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { AxiosError } from 'axios';
import {
  Activity,
  Archive,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FileText,
  Folder,
  HardDrive,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { s3Api } from './services/s3Api';

type Bucket = {
  name: string;
  creationDate?: string;
};

type S3Object = {
  key: string;
  contentType?: string;
  size?: number;
  lastModified?: string;
};

type Row =
  | { type: 'folder'; key: string; name: string }
  | { type: 'object'; key: string; name: string; object: S3Object };

const contentTypeOptions = [
  { label: 'Auto from file', value: 'auto' },
  { label: 'Plain text', value: 'text/plain' },
  { label: 'JPEG image', value: 'image/jpeg' },
  { label: 'PNG image', value: 'image/png' },
  { label: 'WebP image', value: 'image/webp' },
  { label: 'MP4 video', value: 'video/mp4' },
  { label: 'PDF document', value: 'application/pdf' },
  { label: 'JSON', value: 'application/json' },
  { label: 'Binary file', value: 'application/octet-stream' },
  { label: 'Custom', value: 'custom' },
];

const formatBytes = (bytes = 0) => {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const getParentPrefix = (prefix: string) => {
  const chunks = prefix.split('/').filter(Boolean);
  chunks.pop();
  return chunks.length ? `${chunks.join('/')}/` : '';
};

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-sky-50 text-sky-700">
          {icon}
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-0.5 text-lg font-semibold text-slate-950">{value}</p>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('s3_token'));
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [selectedBucket, setSelectedBucket] = useState('');
  const [objects, setObjects] = useState<S3Object[]>([]);
  const [currentPrefix, setCurrentPrefix] = useState('');
  const [newBucketName, setNewBucketName] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [objectName, setObjectName] = useState('');
  const [contentTypeMode, setContentTypeMode] = useState('auto');
  const [customContentType, setCustomContentType] = useState('');
  const [metaKey, setMetaKey] = useState('');
  const [metaValue, setMetaValue] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isLoadingBuckets, setIsLoadingBuckets] = useState(false);
  const [isLoadingObjects, setIsLoadingObjects] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const getErrorText = (error: unknown, fallback: string) => {
    if (error instanceof AxiosError) {
      const data = error.response?.data;
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') {
        return data.message;
      }
    }

    return fallback;
  };

  const fetchBuckets = async () => {
    setIsLoadingBuckets(true);
    setErrorMessage('');
    try {
      const data = await s3Api.listBuckets();
      setBuckets(data);
      if (data.length > 0 && !selectedBucket) setSelectedBucket(data[0].name);
    } catch (error) {
      setErrorMessage(getErrorText(error, 'Unable to load buckets. Confirm the backend is running.'));
    } finally {
      setIsLoadingBuckets(false);
    }
  };

  const fetchObjects = async () => {
    if (!selectedBucket) return;
    setIsLoadingObjects(true);
    setErrorMessage('');
    try {
      const data = await s3Api.listObjects(selectedBucket, currentPrefix);
      setObjects(data.objects || []);
    } catch (error) {
      setErrorMessage(getErrorText(error, 'Unable to load objects for this bucket.'));
    } finally {
      setIsLoadingObjects(false);
    }
  };

  useEffect(() => {
    // Data fetch effect: loads the authenticated bucket inventory.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (token) void fetchBuckets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    // Data fetch effect: refreshes the object browser when navigation changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (selectedBucket) void fetchObjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBucket, currentPrefix]);

  const rows = useMemo<Row[]>(() => {
    const folders = new Map<string, Row>();
    const files: Row[] = [];

    objects.forEach((object) => {
      if (!object.key.startsWith(currentPrefix)) return;
      const relativeKey = object.key.slice(currentPrefix.length);
      if (!relativeKey) return;

      const slashIndex = relativeKey.indexOf('/');
      if (slashIndex >= 0) {
        const folderName = `${relativeKey.slice(0, slashIndex)}/`;
        folders.set(folderName, { type: 'folder', key: `${currentPrefix}${folderName}`, name: folderName });
        return;
      }

      files.push({ type: 'object', key: object.key, name: relativeKey, object });
    });

    const allRows = [...folders.values(), ...files].sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const query = searchTerm.trim().toLowerCase();
    return query ? allRows.filter((row) => row.name.toLowerCase().includes(query)) : allRows;
  }, [currentPrefix, objects, searchTerm]);

  const totalSize = useMemo(() => objects.reduce((sum, object) => sum + (object.size || 0), 0), [objects]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    try {
      const jwt = await s3Api.login(username, password);
      setToken(jwt);
    } catch (error) {
      setErrorMessage(getErrorText(error, 'Authentication failed. Check your credentials and backend status.'));
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('s3_token');
    setToken(null);
    setBuckets([]);
    setObjects([]);
    setSelectedBucket('');
    setCurrentPrefix('');
  };

  const handleCreateBucket = async (event: FormEvent) => {
    event.preventDefault();
    if (!newBucketName.trim()) return;

    try {
      await s3Api.createBucket(newBucketName.toLowerCase().trim());
      setNewBucketName('');
      await fetchBuckets();
    } catch (error) {
      setErrorMessage(getErrorText(error, 'Bucket creation failed. Use a unique DNS-safe bucket name.'));
    }
  };

  const handleDeleteBucket = async (name: string) => {
    if (!confirm(`Delete bucket "${name}"? Empty buckets can be removed safely.`)) return;

    try {
      await s3Api.deleteBucket(name);
      if (selectedBucket === name) {
        setSelectedBucket('');
        setObjects([]);
      }
      await fetchBuckets();
    } catch (error) {
      setErrorMessage(getErrorText(error, 'Bucket deletion failed. The bucket may still contain objects.'));
    }
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selectedBucket) return;

    setIsUploading(true);
    setUploadProgress(0);

    const metadata: Record<string, string> = {};
    if (metaKey.trim() && metaValue.trim()) metadata[metaKey.trim()] = metaValue.trim();

    try {
      const key = objectName.trim() || `${currentPrefix}${file.name}`;
      const selectedContentType =
        contentTypeMode === 'auto'
          ? file.type || 'application/octet-stream'
          : contentTypeMode === 'custom'
            ? customContentType.trim() || 'application/octet-stream'
            : contentTypeMode;

      await s3Api.uploadObject(selectedBucket, key, file, selectedContentType, metadata, setUploadProgress);
      setMetaKey('');
      setMetaValue('');
      setObjectName('');
      await fetchObjects();
    } catch (error) {
      setErrorMessage(getErrorText(error, 'Upload failed. Please retry after checking the backend logs.'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteObject = async (key: string) => {
    if (!confirm(`Delete "${key}" permanently?`)) return;

    try {
      await s3Api.deleteObject(selectedBucket, key);
      await fetchObjects();
    } catch (error) {
      setErrorMessage(getErrorText(error, 'Object deletion failed.'));
    }
  };

  if (!token) {
    return (
      <main className="min-h-screen bg-slate-950 text-white">
        <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
          <section className="flex flex-col justify-between px-6 py-8 sm:px-10 lg:px-14">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-400 text-slate-950">
                <Cloud className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-200">S3 Console</p>
                <h1 className="text-lg font-semibold">Object Storage Manager</h1>
              </div>
            </div>

            <div className="my-16 max-w-2xl">
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-sm text-slate-300">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                Secure bucket and object administration
              </p>
              <h2 className="text-4xl font-semibold leading-tight tracking-normal sm:text-5xl">
                Manage buckets, browse objects, and upload files from one focused console.
              </h2>
              <p className="mt-5 max-w-xl text-base leading-7 text-slate-300">
                A clean dashboard for your S3-compatible backend with fast navigation, metadata-aware uploads, and direct object actions.
              </p>
            </div>

            <div className="grid gap-3 text-sm text-slate-300 sm:grid-cols-3">
              <span className="flex items-center gap-2"><Database className="h-4 w-4 text-sky-300" /> Bucket inventory</span>
              <span className="flex items-center gap-2"><Upload className="h-4 w-4 text-amber-300" /> Stream uploads</span>
              <span className="flex items-center gap-2"><Activity className="h-4 w-4 text-emerald-300" /> Live operations</span>
            </div>
          </section>

          <section className="flex items-center justify-center bg-white px-6 py-10 text-slate-950 lg:px-12">
            <form onSubmit={handleLogin} className="w-full max-w-md">
              <div className="mb-8">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-950 text-white">
                  <Lock className="h-5 w-5" />
                </div>
                <h2 className="text-2xl font-semibold">Sign in</h2>
                <p className="mt-2 text-sm text-slate-500">Use your storage console credentials to continue.</p>
              </div>

              <div className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">Username</span>
                  <input
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                    type="text"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">Password</span>
                  <input
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                    type="password"
                  />
                </label>
              </div>

              {errorMessage && <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{errorMessage}</p>}

              <button className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-950 px-4 text-sm font-semibold text-white transition hover:bg-slate-800">
                Open Console
                <ChevronRight className="h-4 w-4" />
              </button>
            </form>
          </section>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-950 text-amber-300">
              <HardDrive className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold sm:text-lg">Object Storage Manager</h1>
              <p className="truncate text-xs text-slate-500">S3-compatible bucket and object console</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void fetchObjects()}
              className="flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={handleLogout}
              className="flex h-9 items-center gap-2 rounded-lg bg-slate-950 px-3 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-950">Create bucket</h2>
            <form onSubmit={handleCreateBucket} className="mt-3 flex gap-2">
              <input
                value={newBucketName}
                onChange={(event) => setNewBucketName(event.target.value)}
                placeholder="project-assets"
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
              />
              <button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-700 text-white transition hover:bg-sky-800" title="Create bucket">
                <Plus className="h-4 w-4" />
              </button>
            </form>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-950">Buckets</h2>
              <button onClick={() => void fetchBuckets()} className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" title="Refresh buckets">
                <RefreshCw className={`h-4 w-4 ${isLoadingBuckets ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <div className="max-h-[52vh] overflow-y-auto p-2">
              {buckets.length === 0 && (
                <div className="px-3 py-8 text-center text-sm text-slate-500">
                  No buckets yet.
                </div>
              )}
              {buckets.map((bucket) => (
                <button
                  key={bucket.name}
                  onClick={() => {
                    setSelectedBucket(bucket.name);
                    setCurrentPrefix('');
                    setSearchTerm('');
                  }}
                  className={`group flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                    selectedBucket === bucket.name ? 'bg-sky-50 text-sky-800' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Database className="h-4 w-4 shrink-0" />
                    <span className="truncate font-medium">{bucket.name}</span>
                  </span>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleDeleteBucket(bucket.name);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void handleDeleteBucket(bucket.name);
                    }}
                    className="rounded-md p-1 text-slate-400 opacity-100 transition hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100"
                    title="Delete bucket"
                  >
                    <Trash2 className="h-4 w-4" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        </aside>

        <section className="min-w-0 space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat icon={<Archive className="h-5 w-5" />} label="Buckets" value={String(buckets.length)} />
            <Stat icon={<FileText className="h-5 w-5" />} label="Objects" value={String(objects.length)} />
            <Stat icon={<Database className="h-5 w-5" />} label="Storage" value={formatBytes(totalSize)} />
          </div>

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 p-4">
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div className="min-w-0">
                  <div className="mb-2 flex flex-wrap items-center gap-1 text-sm">
                    <button className="font-semibold text-sky-800 hover:underline" onClick={() => setCurrentPrefix('')}>
                      {selectedBucket || 'Select a bucket'}
                    </button>
                    {currentPrefix.split('/').filter(Boolean).map((folder, index, folders) => (
                      <span key={`${folder}-${index}`} className="flex items-center gap-1">
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                        <button
                          className="text-slate-700 hover:text-sky-800 hover:underline"
                          onClick={() => setCurrentPrefix(`${folders.slice(0, index + 1).join('/')}/`)}
                        >
                          {folder}
                        </button>
                      </span>
                    ))}
                  </div>
                  <h2 className="text-xl font-semibold text-slate-950">Object browser</h2>
                </div>

                <div className="flex flex-col gap-2 md:flex-row md:items-center">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="Search this folder"
                      className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100 md:w-56"
                    />
                  </div>
                  <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-amber-400">
                    <Upload className="h-4 w-4" />
                    Upload
                    <input type="file" className="hidden" onChange={handleFileUpload} disabled={isUploading || !selectedBucket} />
                  </label>
                </div>
              </div>

              <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr_1fr_1fr_auto]">
                <input
                  value={objectName}
                  onChange={(event) => setObjectName(event.target.value)}
                  placeholder={currentPrefix ? `${currentPrefix}photo.txt` : 'Object name, optional'}
                  className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                />
                <select
                  value={contentTypeMode}
                  onChange={(event) => setContentTypeMode(event.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                  title="Content type"
                >
                  {contentTypeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {contentTypeMode === 'custom' ? (
                  <input
                    value={customContentType}
                    onChange={(event) => setCustomContentType(event.target.value)}
                    placeholder="video/webm"
                    className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                  />
                ) : (
                  <div className="flex h-10 items-center rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-500">
                    {contentTypeMode === 'auto' ? 'uses selected file type' : contentTypeMode}
                  </div>
                )}
                <input
                  value={metaKey}
                  onChange={(event) => setMetaKey(event.target.value)}
                  placeholder="Metadata key"
                  className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                />
                <input
                  value={metaValue}
                  onChange={(event) => setMetaValue(event.target.value)}
                  placeholder="Metadata value"
                  className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-600 focus:ring-4 focus:ring-sky-100"
                />
                <div className="flex h-10 items-center rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-500">
                  x-amz-meta
                </div>
              </div>
            </div>

            {errorMessage && <div className="border-b border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>}

            {isUploading && (
              <div className="border-b border-sky-100 bg-sky-50 px-4 py-3">
                <div className="mb-2 flex items-center justify-between text-sm font-medium text-sky-800">
                  <span className="flex items-center gap-2"><RefreshCw className="h-4 w-4 animate-spin" /> Uploading object</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-sky-100">
                  <div className="h-full rounded-full bg-sky-700 transition-all" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Name</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 text-right font-semibold">Size</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {currentPrefix && (
                    <tr className="cursor-pointer transition hover:bg-slate-50" onClick={() => setCurrentPrefix(getParentPrefix(currentPrefix))}>
                      <td className="px-4 py-3 font-medium text-sky-800">
                        <span className="flex items-center gap-2"><Folder className="h-4 w-4 text-amber-500" /> Parent folder</span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">Navigation</td>
                      <td className="px-4 py-3 text-right text-slate-400">-</td>
                      <td className="px-4 py-3" />
                    </tr>
                  )}

                  {isLoadingObjects ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-14 text-center text-slate-500">
                        <RefreshCw className="mx-auto mb-3 h-5 w-5 animate-spin text-sky-700" />
                        Loading objects...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-14 text-center">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          <Archive className="h-5 w-5" />
                        </div>
                        <p className="mt-3 font-medium text-slate-800">No objects found</p>
                        <p className="mt-1 text-sm text-slate-500">Upload a file or choose another bucket to continue.</p>
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      if (row.type === 'folder') {
                        return (
                          <tr key={row.key} className="cursor-pointer transition hover:bg-slate-50" onClick={() => setCurrentPrefix(row.key)}>
                            <td className="px-4 py-3 font-medium text-slate-900">
                              <span className="flex items-center gap-2"><Folder className="h-4 w-4 text-amber-500" /> {row.name}</span>
                            </td>
                            <td className="px-4 py-3 text-slate-500">Folder</td>
                            <td className="px-4 py-3 text-right text-slate-400">-</td>
                            <td className="px-4 py-3" />
                          </tr>
                        );
                      }

                      return (
                        <tr key={row.key} className="transition hover:bg-slate-50">
                          <td className="max-w-[360px] px-4 py-3 font-medium text-slate-900">
                            <span className="flex items-center gap-2">
                              <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">{row.name}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">{row.object.contentType || 'application/octet-stream'}</td>
                          <td className="px-4 py-3 text-right font-medium text-slate-700">{formatBytes(row.object.size)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              <a
                                href={s3Api.getDownloadUrl(selectedBucket, row.object.key)}
                                download
                                className="rounded-md p-2 text-slate-500 transition hover:bg-sky-50 hover:text-sky-700"
                                title="Download"
                              >
                                <Download className="h-4 w-4" />
                              </a>
                              <button
                                onClick={() => void handleDeleteObject(row.object.key)}
                                className="rounded-md p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </section>
      </main>
    </div>
  );
}
