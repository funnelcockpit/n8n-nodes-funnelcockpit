import type {
  ICredentialDataDecryptedObject,
  ICredentialType,
  IHttpRequestOptions,
  INodeProperties,
} from 'n8n-workflow';

export const apiOrigin = 'https://api.funnelcockpit.com';

export class FunnelCockpitApi implements ICredentialType {
  name = 'funnelCockpitApi';
  icon = {
    light: 'file:../nodes/FunnelCockpit/funnelcockpit.svg',
    dark: 'file:../nodes/FunnelCockpit/funnelcockpit.dark.svg',
  } as const;
  displayName = 'FunnelCockpit API';
  documentationUrl =
    'https://github.com/funnelcockpit/n8n-nodes-funnelcockpit#credentials';
  properties: INodeProperties[] = [
    {
      displayName: 'Private API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      required: true,
      default: '',
    },
  ];

  async authenticate(
    credentials: ICredentialDataDecryptedObject,
    options: IHttpRequestOptions,
  ) {
    const key = credentials.apiKey;
    if (
      typeof key !== 'string' ||
      !key.trim() ||
      !options.url.startsWith(apiOrigin + '/')
    ) {
      throw new Error(
        'A private API key and a FunnelCockpit API URL are required.',
      );
    }
    return {
      ...options,
      disableFollowRedirect: true,
      headers: { ...options.headers, Authorization: key.trim() },
    };
  }

  test = { request: { url: apiOrigin + '/crms', qs: { limit: 1 } } };
}
