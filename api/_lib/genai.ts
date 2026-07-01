import { GoogleGenAI } from '@google/genai';

type ServiceAccountCredentials = {
  client_email: string;
  private_key: string;
  project_id?: string;
};

let client: GoogleGenAI | null = null;

export function getVertexGenAI(): GoogleGenAI {
  if (client) return client;

  const project = process.env.GOOGLE_CLOUD_PROJECT?.trim();
  const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || 'us-central1';
  if (!project) throw new Error('GOOGLE_CLOUD_PROJECT is required for Vertex AI');

  const rawCredentials =
    process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON ||
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!rawCredentials) {
    throw new Error(
      'Vertex AI credentials are required; AI Studio API-key fallback is disabled.'
    );
  }

  const credentials = JSON.parse(rawCredentials) as ServiceAccountCredentials;
  if (!credentials.client_email || !credentials.private_key) {
    throw new Error('Vertex AI service-account credentials are incomplete');
  }
  credentials.private_key = credentials.private_key.replace(/\\n/g, '\n');

  client = new GoogleGenAI({
    vertexai: true,
    project,
    location,
    googleAuthOptions: {
      credentials,
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    },
  });
  return client;
}
