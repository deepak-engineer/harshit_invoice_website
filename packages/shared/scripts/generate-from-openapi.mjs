#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sharedRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(sharedRoot, '..', '..');
const openApiPath = path.join(repoRoot, 'docs', 'openapi.yaml');
const generatedDir = path.join(sharedRoot, 'src', 'generated');

fs.mkdirSync(generatedDir, { recursive: true });

const rawYaml = fs.readFileSync(openApiPath, 'utf8');
const doc = YAML.parse(rawYaml);

if (!doc || typeof doc !== 'object' || !doc.components?.schemas || !doc.paths) {
  throw new Error(`Invalid OpenAPI document at ${openApiPath}`);
}

const schemas = doc.components.schemas;

function refName(refStr) {
  return refStr.replace('#/components/schemas/', '');
}

function schemaToTs(schema, indent = '  ') {
  if (!schema || typeof schema !== 'object') {
    return 'unknown';
  }
  if (schema.$ref) {
    return refName(schema.$ref);
  }
  let baseType = 'unknown';
  if (Array.isArray(schema.enum)) {
    baseType = schema.enum.map((v) => JSON.stringify(v)).join(' | ');
  } else if (schema.type === 'string') {
    baseType = 'string';
  } else if (schema.type === 'integer' || schema.type === 'number') {
    baseType = 'number';
  } else if (schema.type === 'boolean') {
    baseType = 'boolean';
  } else if (schema.type === 'array') {
    const itemTs = schemaToTs(schema.items, indent);
    baseType = `${itemTs}[]`;
  } else if (schema.type === 'object') {
    if (schema.properties) {
      const req = new Set(schema.required || []);
      const lines = Object.entries(schema.properties).map(([prop, propSchema]) => {
        const optional = req.has(prop) ? '' : '?';
        return `${indent}${prop}${optional}: ${schemaToTs(propSchema, indent + '  ')};`;
      });
      baseType = `{\n${lines.join('\n')}\n${indent.slice(2)}}`;
    } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
      baseType = `Record<string, ${schemaToTs(schema.additionalProperties, indent)}>`;
    } else {
      baseType = 'Record<string, unknown>';
    }
  }

  return schema.nullable ? `${baseType} | null` : baseType;
}

const typeLines = [
  '/* eslint-disable */',
  '// AUTO-GENERATED from docs/openapi.yaml via `npm run generate` — DO NOT EDIT MANUALLY.',
  '',
];

for (const [name, schema] of Object.entries(schemas)) {
  if (schema.type === 'object' && schema.properties) {
    const body = schemaToTs(schema, '  ');
    typeLines.push(`export interface ${name} ${body}`);
  } else {
    typeLines.push(`export type ${name} = ${schemaToTs(schema, '  ')};`);
  }
  typeLines.push('');
}

const generatedTypesPath = path.join(generatedDir, 'openapi.types.ts');
fs.writeFileSync(generatedTypesPath, `${typeLines.join('\n')}`, 'utf8');

// Collect operations from paths
const resolvedParams = doc.components.parameters || {};
const resolveParam = (p) => (p.$ref ? resolvedParams[p.$ref.replace('#/components/parameters/', '')] : p);

const usedTypes = new Set(Object.keys(schemas));
const operations = [];

for (const [routePath, methods] of Object.entries(doc.paths)) {
  for (const [httpMethod, op] of Object.entries(methods)) {
    const upper = httpMethod.toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(upper)) continue;

    const opId = op.operationId;
    if (!opId) {
      throw new Error(`Missing operationId on ${upper} ${routePath}`);
    }

    const params = (op.parameters || []).map(resolveParam);
    const pathParams = params.filter((p) => p.in === 'path');
    const queryParams = params.filter((p) => p.in === 'query');
    const hasIdempotency = params.some((p) => p.in === 'header' && p.name === 'Idempotency-Key');

    const bodySchema = op.requestBody?.content?.['application/json']?.schema || null;
    const bodyTs = bodySchema ? schemaToTs(bodySchema, '  ') : null;

    const okResp = op.responses?.['200'] || op.responses?.['201'];
    const respSchema = okResp?.content?.['application/json']?.schema || null;
    const respTs = respSchema ? schemaToTs(respSchema, '  ') : 'unknown';

    operations.push({
      opId,
      method: upper,
      routePath,
      pathParams,
      queryParams,
      hasIdempotency,
      bodyTs,
      respTs,
      requiresAuth: Array.isArray(op.security) && op.security.length > 0,
    });
  }
}

const clientLines = [
  '/* eslint-disable */',
  '// AUTO-GENERATED from docs/openapi.yaml via `npm run generate` — DO NOT EDIT MANUALLY.',
  '',
  `import type {\n  ${Array.from(usedTypes).join(',\n  ')},\n} from './openapi.types.ts';`,
  '',
  'export interface RequestOptions {',
  '  idempotencyKey?: string;',
  '  signal?: AbortSignal;',
  '  headers?: Record<string, string>;',
  '}',
  '',
  'export interface ClientConfig {',
  '  baseUrl: string;',
  '  getAccessToken?: () => string | null | Promise<string | null>;',
  '  getCsrfToken?: () => string | null | Promise<string | null>;',
  '  onRefreshTokens?: () => Promise<string | null>;',
  '  fetchImpl?: typeof fetch;',
  '}',
  '',
  'export class CronsApiError extends Error {',
  '  public readonly status: number;',
  '  public readonly code: string;',
  '  public readonly fields?: Record<string, string>;',
  '',
  '  constructor(status: number, detail: ErrorDetail) {',
  '    super(detail.message);',
  "    this.name = 'CronsApiError';",
  '    this.status = status;',
  '    this.code = detail.code;',
  '    this.fields = detail.fields;',
  '  }',
  '}',
  '',
  'export class CronsApiClient {',
  '  private readonly baseUrl: string;',
  '  private readonly config: ClientConfig;',
  '',
  '  constructor(config: ClientConfig) {',
  "    this.baseUrl = config.baseUrl.replace(/\\/+$/, '');",
  '    this.config = config;',
  '  }',
  '',
  '  private async request<T>(',
  '    method: string,',
  '    path: string,',
  '    options?: RequestOptions & { query?: Record<string, string | number | undefined>; body?: unknown; retryOn401?: boolean }',
  '  ): Promise<T> {',
  '    const fetchFn = this.config.fetchImpl ?? globalThis.fetch;',
  '    let url = `${this.baseUrl}${path}`;',
  '    if (options?.query) {',
  '      const qs = new URLSearchParams();',
  '      for (const [k, v] of Object.entries(options.query)) {',
  "        if (v !== undefined && v !== null && v !== '') {",
  '          qs.set(k, String(v));',
  '        }',
  '      }',
  '      const qsStr = qs.toString();',
  '      if (qsStr) url += `?${qsStr}`;',
  '    }',
  '',
  '    const headers: Record<string, string> = {',
  "      Accept: 'application/json',",
  '      ...(options?.headers ?? {}),',
  '    };',
  '',
  '    if (options?.body !== undefined) {',
  "      headers['Content-Type'] = 'application/json';",
  '    }',
  '    if (options?.idempotencyKey) {',
  "      headers['Idempotency-Key'] = options.idempotencyKey;",
  '    }',
  '',
  '    const accessToken = this.config.getAccessToken ? await this.config.getAccessToken() : null;',
  '    if (accessToken) {',
  '      headers.Authorization = `Bearer ${accessToken}`;',
  "    } else if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && this.config.getCsrfToken) {",
  '      const csrf = await this.config.getCsrfToken();',
  "      if (csrf) headers['X-CSRF-Token'] = csrf;",
  '    }',
  '',
  '    const res = await fetchFn(url, {',
  '      method,',
  '      headers,',
  "      credentials: 'include',",
  '      signal: options?.signal,',
  '      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,',
  '    });',
  '',
  '    if (res.status === 401 && options?.retryOn401 !== false && this.config.onRefreshTokens) {',
  '      const nextToken = await this.config.onRefreshTokens();',
  '      if (nextToken) {',
  '        return this.request<T>(method, path, { ...options, retryOn401: false });',
  '      }',
  '    }',
  '',
  '    const rawText = await res.text();',
  '    const parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};',
  '',
  '    if (!res.ok) {',
  '      const errPayload = (parsed.error as ErrorDetail | undefined) ?? {',
  "        code: `HTTP_${res.status}`,",
  '        message: res.statusText || "Request failed",',
  '      };',
  '      throw new CronsApiError(res.status, errPayload);',
  '    }',
  '',
  '    return parsed as unknown as T;',
  '  }',
  '',
];

for (const op of operations) {
  const args = [];
  for (const pp of op.pathParams) {
    args.push(`${pp.name}: ${pp.schema?.type === 'integer' ? 'number' : 'string'}`);
  }
  if (op.bodyTs) {
    args.push(`body: ${op.bodyTs}`);
  }
  if (op.queryParams.length > 0) {
    const qProps = op.queryParams
      .map((qp) => `${qp.name}?: ${qp.schema?.type === 'integer' ? 'number' : 'string'}`)
      .join('; ');
    args.push(`query?: { ${qProps} }`);
  }
  args.push('options?: RequestOptions');

  const pathTemplate = op.routePath.replace(/\{([^}]+)\}/g, '${encodeURIComponent(String($1))}');
  const reqCallParts = [];
  if (op.queryParams.length > 0) reqCallParts.push('query');
  if (op.bodyTs) reqCallParts.push('body');
  const extraOpts = reqCallParts.length > 0 ? `{ ...options, ${reqCallParts.join(', ')} }` : 'options';

  clientLines.push(`  public ${op.opId}(${args.join(', ')}): Promise<${op.respTs}> {`);
  clientLines.push(`    return this.request<${op.respTs}>('${op.method}', \`${pathTemplate}\`, ${extraOpts});`);
  clientLines.push('  }');
  clientLines.push('');
}

clientLines.push('}');
clientLines.push('');

fs.writeFileSync(path.join(generatedDir, 'client.ts'), clientLines.join('\n'), 'utf8');
console.log(`Generated ${Object.keys(schemas).length} schemas and ${operations.length} client methods into packages/shared/src/generated.`);
