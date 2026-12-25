import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from 'n8n-workflow';

import {
  authentication,
  credentials,
  list,
  loadOptions,
  request,
  resourceId,
} from '../api';

async function runAction(
  context: IExecuteFunctions,
  index: number,
): Promise<IDataObject> {
  const param = (name: string) => context.getNodeParameter(name, index);
  const operation = param('operation');
  if (operation === 'upsert' || operation === 'find') {
    const email = String(param('email') ?? '').trim();
    if (!email)
      throw new NodeOperationError(
        context.getNode(),
        'An email address is required.',
      );
    if (operation === 'find') {
      const [contact] = await list(context, '/email/contacts', {
        email,
        limit: 1,
      });
      return contact
        ? { ...contact, contactId: contact._id, found: true }
        : { email, found: false };
    }

    const crmId = resourceId(param('crmId'));
    // Older API deployments only validate the credentials when crmTagIds is present.
    const body: IDataObject = { email, crmTagIds: [] };
    const fields = param('fields') as IDataObject;
    for (const key of ['firstName', 'lastName', 'phone', 'company']) {
      const value = fields[key];
      if (typeof value === 'string' && value.trim()) body[key] = value.trim();
    }
    const result = await request(context, `/crm/${crmId}/contact`, {
      method: 'POST',
      body,
    });
    return { contactId: resourceId(result?.contactId), email, crmId };
  }

  const contactId = resourceId(param('contactId'));
  const tagId = resourceId(param('tagId'));
  if (operation === 'addTag') {
    await request(context, '/email/tag', {
      method: 'POST',
      body: { contactId, tagId },
    });
  } else if (operation === 'removeTag') {
    await request(context, `/email/contacts/${contactId}/tags/${tagId}`, {
      method: 'DELETE',
    });
  } else {
    throw new NodeOperationError(
      context.getNode(),
      'Unknown FunnelCockpit operation.',
    );
  }
  return { contactId, tagId, operation, accepted: true };
}

export class FunnelCockpit implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'FunnelCockpit',
    name: 'funnelCockpit',
    icon: {
      light: 'file:funnelcockpit.svg',
      dark: 'file:funnelcockpit.dark.svg',
    },
    group: ['transform'],
    usableAsTool: true,
    version: 1,
    description:
      'Find contacts by email, sync CRM contacts and manage email tags',
    subtitle: '={{$parameter["operation"]}}',
    defaults: { name: 'FunnelCockpit' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials,
    properties: [
      authentication,
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        default: 'upsert',
        options: [
          {
            name: 'Add Email Tag',
            value: 'addTag',
            action: 'Add an email tag',
          },
          {
            name: 'Create or Update',
            value: 'upsert',
            action: 'Create or update a CRM contact',
          },
          {
            name: 'Find Contact by Email',
            value: 'find',
            action: 'Find a contact by email',
          },
          {
            name: 'Remove Email Tag',
            value: 'removeTag',
            action: 'Remove an email tag',
          },
        ],
      },
      {
        displayName: 'CRM Name or ID',
        name: 'crmId',
        description:
          'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
        type: 'options',
        typeOptions: { loadOptionsMethod: 'getCrms' },
        default: '',
        required: true,
        displayOptions: { show: { operation: ['upsert'] } },
      },
      {
        displayName: 'Email',
        name: 'email',
        placeholder: 'name@email.com',
        type: 'string',
        default: '={{ $json.email }}',
        required: true,
        displayOptions: { show: { operation: ['upsert', 'find'] } },
      },
      {
        displayName: 'Additional Fields',
        name: 'fields',
        type: 'collection',
        default: {},
        placeholder: 'Add Field',
        displayOptions: { show: { operation: ['upsert'] } },
        options: [
          {
            displayName: 'Company',
            name: 'company',
            type: 'string',
            default: '',
          },
          {
            displayName: 'First Name',
            name: 'firstName',
            type: 'string',
            default: '',
          },
          {
            displayName: 'Last Name',
            name: 'lastName',
            type: 'string',
            default: '',
          },
          { displayName: 'Phone', name: 'phone', type: 'string', default: '' },
        ],
      },
      {
        displayName: 'Contact ID',
        name: 'contactId',
        type: 'string',
        default: '={{ $json.contactId }}',
        required: true,
        displayOptions: { show: { operation: ['addTag', 'removeTag'] } },
      },
      {
        displayName:
          'Changing email tags can send messages or trigger automations. Check the recipient’s consent and the tag configuration before executing.',
        name: 'tagNotice',
        type: 'notice',
        default: '',
        displayOptions: { show: { operation: ['addTag', 'removeTag'] } },
      },
      {
        displayName: 'Email Tag Name or ID',
        name: 'tagId',
        description:
          'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
        type: 'options',
        default: '',
        required: true,
        typeOptions: { loadOptionsMethod: 'getTags' },
        displayOptions: { show: { operation: ['addTag', 'removeTag'] } },
      },
    ],
  };

  methods = {
    loadOptions: {
      getCrms: loadOptions('/crms'),
      getTags: loadOptions('/email/tags'),
    },
  };

  async execute(this: IExecuteFunctions) {
    const output: INodeExecutionData[] = [];
    for (const [index] of this.getInputData().entries()) {
      try {
        output.push({
          json: await runAction(this, index),
          pairedItem: { item: index },
        });
      } catch (error) {
        if (!this.continueOnFail()) {
          throw new NodeOperationError(
            this.getNode(),
            error instanceof Error
              ? error.message
              : 'FunnelCockpit request failed',
            { itemIndex: index },
          );
        }
        output.push({
          json: { error: (error as Error).message },
          pairedItem: { item: index },
        });
      }
    }
    return [output];
  }
}
