import { expect, test } from 'bun:test';
import type {
  IDataObject,
  IExecuteFunctions,
  ILoadOptionsFunctions,
  IHttpRequestOptions,
  IPollFunctions,
} from 'n8n-workflow';

import {
  FunnelCockpitApi,
  apiOrigin,
} from './credentials/FunnelCockpitApi.credentials';
import { FunnelCockpitOAuth2Api } from './credentials/FunnelCockpitOAuth2Api.credentials';
import { FunnelCockpit } from './nodes/FunnelCockpit/FunnelCockpit.node';
import { FunnelCockpitTrigger } from './nodes/FunnelCockpitTrigger/FunnelCockpitTrigger.node';

const credential = new FunnelCockpitApi();
const oauth = new FunnelCockpitOAuth2Api();
const trigger = new FunnelCockpitTrigger();
const action = new FunnelCockpit();

function helpers(
  handle: (request: IHttpRequestOptions) => unknown,
  expected = credential.name,
) {
  return {
    async httpRequestWithAuthentication(
      name: string,
      options: IHttpRequestOptions,
    ) {
      expect(name).toBe(expected);
      if (name === credential.name) {
        const request = await credential.authenticate(
          { apiKey: 'test-key' },
          options,
        );
        expect(request.headers.Authorization).toBe('test-key');
        expect(request.disableFollowRedirect).toBe(true);
        return handle(request);
      }
      expect(options.disableFollowRedirect).toBe(true);
      expect(options.ignoreHttpStatusErrors).toEqual({
        ignore: true,
        except: [401],
      });
      expect(options.headers).toBeUndefined();
      return handle(options);
    },
  };
}

test('explicit API key credentials remain available for dropdowns', async () => {
  const options = await action.methods.loadOptions.getCrms.call({
    getCurrentNodeParameter: (
      key: string,
    ): ReturnType<ILoadOptionsFunctions['getCurrentNodeParameter']> =>
      key === 'authentication' ? 'apiKey' : undefined,
    helpers: helpers(
      () => ({ statusCode: 200, body: [{ _id: 'crm1', name: 'Sales' }] }),
      credential.name,
    ),
  } as ILoadOptionsFunctions);
  expect(options).toEqual([{ name: 'Sales', value: 'crm1' }]);
});

function pollContext(
  parameters: Record<string, string>,
  requestHelpers: ReturnType<typeof helpers>,
) {
  const state = {};
  const context: Pick<
    IPollFunctions,
    'getMode' | 'getNode' | 'getNodeParameter' | 'getWorkflowStaticData'
  > = {
    getMode: () => 'trigger',
    getNode: () => ({
      id: 'trigger',
      name: 'FunnelCockpit Trigger',
      type: trigger.description.name,
      typeVersion: 1,
      position: [0, 0],
      parameters,
    }),
    getNodeParameter: (key) => parameters[key],
    getWorkflowStaticData: () => state,
  };
  return { ...context, helpers: requestHelpers } as IPollFunctions;
}

test('private key is required and never forwarded to another host', async () => {
  await expect(
    credential.authenticate({ apiKey: ' ' }, { url: apiOrigin + '/crms' }),
  ).rejects.toThrow();
  await expect(
    credential.authenticate(
      { apiKey: 'test-key' },
      { url: apiOrigin + '.example.org/crms' },
    ),
  ).rejects.toThrow();
});

test.each(['apiKey', 'oauth2'])(
  'saved form lead to CRM contact to email tag via %s, with no history replay',
  async (authentication) => {
    const expected = authentication === 'oauth2' ? oauth.name : credential.name;
    const submissions = [
      {
        _id: 'old',
        createdAt: '2026-01-01T10:00:00Z',
        fields: { field0: 'old@example.org' },
      },
    ];
    const context = pollContext(
      { authentication, event: 'submission', formId: 'form1' },
      helpers(({ url }) => {
        expect(url).toBe(apiOrigin + '/form/form1/submissions');
        return { statusCode: 200, body: submissions };
      }, expected),
    );
    expect(await trigger.poll.call(context)).toBeNull();
    const email = 'lead@example.org';
    submissions.unshift({
      _id: 'new',
      createdAt: '2026-01-01T10:01:00Z',
      fields: { field0: email },
    });
    const result = await trigger.poll.call(context);
    const fields = result?.[0][0].json.fields as IDataObject;
    expect(await trigger.poll.call(context)).toBeNull();

    const params: IDataObject = {
      authentication,
      operation: 'upsert',
      crmId: 'crm1',
      email: fields.field0,
      fields: { firstName: 'Ada', confirmed: true },
    };
    const execute = () =>
      action.execute.call({
        getInputData: () => [{ json: {} }],
        getNodeParameter: (key: string) => params[key],
        continueOnFail: () => false,
        helpers: helpers(({ url, method, body }) => {
          expect(method).toBe('POST');
          if (url === apiOrigin + '/crm/crm1/contact') {
            expect(body).toEqual({ email, firstName: 'Ada', crmTagIds: [] });
            return {
              statusCode: 200,
              body: { success: true, contactId: 'contact1' },
            };
          }
          expect(url).toBe(apiOrigin + '/email/tag');
          expect(body).toEqual({ contactId: 'contact1', tagId: 'tag1' });
          return { statusCode: 200, body: '' };
        }, expected),
      } as IExecuteFunctions);
    const [[contact]] = await execute();
    Object.assign(params, {
      operation: 'addTag',
      contactId: contact.json.contactId,
      tagId: 'tag1',
    });
    const [[tag]] = await execute();
    expect(tag.json.accepted).toBe(true);
    expect(tag.pairedItem).toEqual({ item: 0 });
  },
);

test('failed page and manual samples preserve the cursor across tied contact timestamps', async () => {
  const contact = (id: number) => ({
    _id: String(id),
    createdAt: '2026-01-01T10:00:00Z',
  });
  let rows = [contact(0)];
  let fail = false;
  const context = pollContext(
    { event: 'contact' },
    helpers(({ url, qs }) => {
      expect(url).toBe(apiOrigin + '/email/contacts');
      const start = Number(qs?.page) * Number(qs?.limit);
      if (start && fail) return { statusCode: 429 };
      return {
        statusCode: 200,
        body: rows.slice(start, start + Number(qs?.limit)),
      };
    }),
  );
  expect(await trigger.poll.call(context)).toBeNull();
  rows = Array.from({ length: 102 }, (_, i) => contact(101 - i));
  context.getMode = () => 'manual';
  expect((await trigger.poll.call(context))?.[0][0].json.contactId).toBe('101');
  context.getMode = () => 'trigger';
  fail = true;
  await expect(trigger.poll.call(context)).rejects.toThrow('429');
  fail = false;
  expect((await trigger.poll.call(context))?.[0]).toHaveLength(101);
  expect(await trigger.poll.call(context)).toBeNull();
});

test('continue on error isolates invalid IDs and redacts failed requests', async () => {
  const result = await action.execute.call({
    getInputData: () => [{}, {}, {}],
    getNodeParameter: (key: string, index: number) => {
      if (key === 'operation') return 'removeTag';
      if (key === 'tagId') return 'tag1';
      return ['../other', 'missing', 'valid'][index];
    },
    continueOnFail: () => true,
    helpers: helpers(({ url, method }) => {
      expect(method).toBe('DELETE');
      if (url.endsWith('/missing/tags/tag1'))
        return { statusCode: 403, body: { error: 'private data' } };
      expect(url).toBe(apiOrigin + '/email/contacts/valid/tags/tag1');
      return { statusCode: 200, body: { success: true } };
    }),
  } as IExecuteFunctions);
  expect(result[0][0].json.error).toContain('resource ID');
  expect(result[0][1].json.error).toContain('403');
  expect(result[0][2].pairedItem).toEqual({ item: 2 });
  expect(result[0][2].json.accepted).toBe(true);
  expect(JSON.stringify(result)).not.toContain('private data');
});

test('find by email returns a contact ID or an explicit miss, never an unfiltered list', async () => {
  const emails = ['lead@example.org', 'unknown@example.org', ''];
  const [results] = await action.execute.call({
    getNode: () => ({
      id: 'action',
      name: 'FunnelCockpit',
      type: action.description.name,
      typeVersion: 1,
      position: [0, 0],
      parameters: {},
    }),
    getInputData: () => emails.map(() => ({ json: {} })),
    getNodeParameter: (key: string, index: number) =>
      key === 'operation' ? 'find' : emails[index],
    continueOnFail: () => true,
    helpers: helpers(({ url, qs }) => {
      expect(url).toBe(apiOrigin + '/email/contacts');
      expect(qs?.limit).toBe(1);
      return {
        statusCode: 200,
        body: qs?.email === emails[0] ? [{ _id: 'contact1' }] : [],
      };
    }),
  } as IExecuteFunctions);
  expect(results[0].json.contactId).toBe('contact1');
  expect(results[1].json.found).toBe(false);
  expect(results[2].json.error).toContain('email');
});
