import axios from 'axios';

const API_BASE = 'http://localhost:8080/api/v1';
const encodePathPart = (value: string) => encodeURIComponent(value);
const encodeObjectKey = (value: string) => value.split('/').map(encodePathPart).join('/');

const api = axios.create({
  baseURL: API_BASE,
});

// Automatically attach Bearer token to every single outbound storage request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('s3_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const s3Api = {
  login: async (username: string, password: string) => {
    const res = await api.post('/auth/login', { username, password });
    localStorage.setItem('s3_token', res.data.accessToken);
    return res.data.accessToken;
  },

  listBuckets: async () => {
    const res = await api.get('/buckets');
    return res.data; // Expected format: [{name: "photos", creationDate: "..."}]
  },

  createBucket: async (bucketName: string) => {
    return api.put(`/buckets/${encodePathPart(bucketName)}`);
  },

  deleteBucket: async (bucketName: string) => {
    return api.delete(`/buckets/${encodePathPart(bucketName)}`);
  },

  listObjects: async (bucket: string, prefix = '', limit = 50, continuationToken = '') => {
    const res = await api.get(`/buckets/${encodePathPart(bucket)}/objects`, {
      params: { prefix, limit, continuationToken }
    });
    return res.data; 
  },

  uploadObject: async (
    bucket: string,
    key: string,
    file: File,
    contentType: string,
    metadata: Record<string, string>,
    onProgress: (p: number) => void
  ) => {
    const headers: Record<string, string> = {
      'Content-Type': contentType || file.type || 'application/octet-stream',
    };

    // Safely append custom user meta tags directly to the outbound headers matrix
    Object.entries(metadata).forEach(([k, v]) => {
      headers[`x-amz-meta-${k.toLowerCase()}`] = v;
    });

    return api.put(`/buckets/${encodePathPart(bucket)}/objects/${encodeObjectKey(key)}`, file, {
      headers,
      onUploadProgress: (progressEvent) => {
        const percent = Math.round((progressEvent.loaded * 100) / (progressEvent.total || 1));
        onProgress(percent);
      },
    });
  },

  deleteObject: async (bucket: string, key: string) => {
    return api.delete(`/buckets/${encodePathPart(bucket)}/objects/${encodeObjectKey(key)}`);
  },

  getDownloadUrl: (bucket: string, key: string) => {
    const token = localStorage.getItem('s3_token');
    const params = new URLSearchParams();
    if (token) params.set('token', token);
    return `${API_BASE}/buckets/${encodePathPart(bucket)}/objects/${encodeObjectKey(key)}?${params.toString()}`;
  }
};
