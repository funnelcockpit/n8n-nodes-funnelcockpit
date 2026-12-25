import type {
  IDataObject,
  IExecuteFunctions,
  IHttpRequestOptions,
  ILoadOptionsFunctions,
  IPollFunctions,
  INodeProperties,
} from 'n8n-workflow';

import { apiOrigin } from '../credentials/FunnelCockpitApi.credentials';

type Context = IExecuteFunctions | IPollFunctions | ILoadOptionsFunctions;

export const authentication: INodeProperties = {
  displayName: 'Authentication',
  name: 'authentication',
  type: 'options',
  noDataExpression: true,
  default: 'apiKey',
  options: [
    { name: 'OAuth2 (Requires Partner App Access)', value: 'oauth2' },
    { name: 'Private API Key', value: 'apiKey' },
  ],
};

export const credentials = [
  {
    name: 'funnelCockpitOAuth2Api',
    required: true,
    displayOptions: { show: { authentication: ['oauth2'] } },
  },
  {
    name: 'funnelCockpitApi',
    required: true,
    displayOptions: { show: { authentication: ['apiKey'] } },
  },
];

export function credentialType(context: Context) {
  const method =
    'getCurrentNodeParameter' in context
      ? context.getCurrentNodeParameter('authentication')
      : context.getNodeParameter('authentication', 0);
  return method === 'oauth2' ? 'funnelCockpitOAuth2Api' : 'funnelCockpitApi';
}

export function resourceId(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(value.trim())) {
    throw new Error('Enter a valid FunnelCockpit resource ID.');
  }
  return value.trim();
}

export async function request(
  context: Context,
  path: string,
  options: Pick<IHttpRequestOptions, 'method' | 'body' | 'qs'> = {},
) {
  const response = await context.helpers.httpRequestWithAuthentication
    .call(context, credentialType(context), {
      url: apiOrigin + path,
      method: 'GET',
      ...options,
      timeout: 15000,
      json: true,
      returnFullResponse: true,
      disableFollowRedirect: true,
      // n8n refreshes OAuth tokens when the HTTP helper rejects a 401.
      ignoreHttpStatusErrors: { ignore: true, except: [401] },
    })
    .catch(() => {
      // Transport errors may contain the authenticated request.
      throw new Error(
        'FunnelCockpit connection failed. Check your credentials or reconnect the account.',
      );
    });
  const { statusCode, body } = response;
  if (
    !Number.isInteger(statusCode) ||
    statusCode < 200 ||
    statusCode >= 300 ||
    body?.error ||
    body?.success === false
  ) {
    const hint =
      statusCode === 401 || statusCode === 403
        ? 'Check account permissions, granted scopes and resource ownership.'
        : statusCode === 429
          ? 'Reduce the polling frequency or retry later.'
          : 'Check the supplied IDs and fields.';
    throw new Error(
      `FunnelCockpit request failed (HTTP ${statusCode}). ${hint}`,
    );
  }
  return body;
}

export async function list(
  context: Context,
  path: string,
  qs: IDataObject,
): Promise<IDataObject[]> {
  const body = await request(context, path, { qs });
  if (!Array.isArray(body))
    throw new Error('Expected a list from FunnelCockpit.');
  return body;
}

export function loadOptions(path: string) {
  return async function (this: ILoadOptionsFunctions) {
    const options = [];
    for (let page = 0; ; page++) {
      const results = await list(this, path, { page, limit: 100 });
      for (const row of results) {
        const value = resourceId(row._id);
        options.push({ name: String(row.name || value), value });
      }
      if (results.length < 100) return options;
    }
  };
}
