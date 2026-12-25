import type { ICredentialType, INodeProperties } from 'n8n-workflow';

import { apiOrigin } from './FunnelCockpitApi.credentials';

const issuer = 'https://app.funnelcockpit.com/api/oauth-apps';

export class FunnelCockpitOAuth2Api implements ICredentialType {
  name = 'funnelCockpitOAuth2Api';
  icon = {
    light: 'file:../nodes/FunnelCockpit/funnelcockpit.svg',
    dark: 'file:../nodes/FunnelCockpit/funnelcockpit.dark.svg',
  } as const;
  displayName = 'FunnelCockpit OAuth2 API';
  extends = ['oAuth2Api'];
  documentationUrl =
    'https://github.com/funnelcockpit/n8n-nodes-funnelcockpit#credentials';

  properties: INodeProperties[] = [
    {
      displayName: 'Grant Type',
      name: 'grantType',
      type: 'hidden',
      default: 'pkce',
    },
    {
      displayName: 'Authorization URL',
      name: 'authUrl',
      type: 'hidden',
      default: issuer + '/oauth2/authorize',
    },
    {
      displayName: 'Access Token URL',
      name: 'accessTokenUrl',
      type: 'hidden',
      default: issuer + '/oauth2/token',
    },
    {
      displayName: 'Resource URL',
      name: 'resourceUrl',
      type: 'hidden',
      default: apiOrigin,
    },
    {
      displayName: 'Authentication',
      name: 'authentication',
      type: 'hidden',
      default: 'body',
    },
    {
      displayName: 'Client Secret',
      name: 'clientSecret',
      typeOptions: { password: true },
      type: 'hidden',
      default: '',
    },
    {
      displayName: 'Auth URI Query Parameters',
      name: 'authQueryParameters',
      type: 'hidden',
      default: '',
    },
    {
      displayName: 'Scope',
      name: 'scope',
      type: 'hidden',
      default:
        'offline_access forms:read contacts:read crm:read crm:write email_tags:read email_tags:write',
    },
  ];
}
