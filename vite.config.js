import { defineConfig } from 'vite';
import fs from 'fs';
import path from 'path';

const LOCAL_DATA_DIR = path.resolve(process.cwd(), 'local-data');
const MAIN_DB_PATH = path.join(LOCAL_DATA_DIR, 'quiz-hub-data.json');

const DEFAULT_DB = {
  users: [],
  attempts: [],
  questionResponses: [],
  codingSolutions: [],
  sessions: [],
  settings: {}
};

function ensureLocalDataDir() {
  if (!fs.existsSync(LOCAL_DATA_DIR)) {
    fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(MAIN_DB_PATH)) {
    fs.writeFileSync(MAIN_DB_PATH, JSON.stringify(DEFAULT_DB, null, 2), 'utf-8');
  }
}

function saveSplitFiles(dbData) {
  try {
    ensureLocalDataDir();
    if (dbData.users) {
      fs.writeFileSync(path.join(LOCAL_DATA_DIR, 'users.json'), JSON.stringify(dbData.users, null, 2), 'utf-8');
    }
    if (dbData.attempts) {
      fs.writeFileSync(path.join(LOCAL_DATA_DIR, 'attempts.json'), JSON.stringify(dbData.attempts, null, 2), 'utf-8');
    }
    if (dbData.questionResponses) {
      fs.writeFileSync(path.join(LOCAL_DATA_DIR, 'questionResponses.json'), JSON.stringify(dbData.questionResponses, null, 2), 'utf-8');
    }
    if (dbData.codingSolutions) {
      fs.writeFileSync(path.join(LOCAL_DATA_DIR, 'codingSolutions.json'), JSON.stringify(dbData.codingSolutions, null, 2), 'utf-8');
    }
  } catch (err) {
    console.error('Error saving split JSON files:', err);
  }
}

function jsonDiskPlugin() {
  return {
    name: 'json-disk-persistence',
    configureServer(server) {
      ensureLocalDataDir();

      server.middlewares.use((req, res, next) => {
        if (req.url === '/api/db' && req.method === 'GET') {
          try {
            ensureLocalDataDir();
            const content = fs.readFileSync(MAIN_DB_PATH, 'utf-8');
            res.setHeader('Content-Type', 'application/json');
            res.end(content || JSON.stringify(DEFAULT_DB));
          } catch (e) {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(DEFAULT_DB));
          }
          return;
        }

        if (req.url === '/api/db' && req.method === 'POST') {
          let body = '';
          req.on('data', chunk => { body += chunk; });
          req.on('end', () => {
            try {
              ensureLocalDataDir();
              const parsed = JSON.parse(body);
              const merged = { ...DEFAULT_DB, ...parsed };
              fs.writeFileSync(MAIN_DB_PATH, JSON.stringify(merged, null, 2), 'utf-8');
              saveSplitFiles(merged);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, timestamp: new Date().toISOString() }));
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        next();
      });
    }
  };
}

export default defineConfig({
  plugins: [jsonDiskPlugin()],
  server: {
    port: 5173
  }
});
