import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
  IDataObject,
  INodeType,
  INodeTypeDescription,
  IPollFunctions,
} from 'n8n-workflow';

import {
  authentication,
  credentials,
  credentialType,
  list,
  loadOptions,
  resourceId,
} from '../api';

type Cursor = { source: string; timestamp: number; ids: string[] };

export class FunnelCockpitTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'FunnelCockpit Trigger',
    name: 'funnelCockpitTrigger',
    icon: {
      light: 'file:../FunnelCockpit/funnelcockpit.svg',
      dark: 'file:../FunnelCockpit/funnelcockpit.dark.svg',
    },
    group: ['trigger'],
    version: 1,
    description:
      'Start a workflow when a form submission is saved or a new contact is created',
    subtitle: '={{$parameter["event"]}}',
    defaults: { name: 'FunnelCockpit Trigger' },
    polling: true,
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials,
    properties: [
      authentication,
      {
        displayName: 'Trigger On',
        name: 'event',
        type: 'options',
        noDataExpression: true,
        default: 'submission',
        options: [
          {
            name: 'New Form Submission',
            value: 'submission',
            description: 'Requires submission storage on the form',
          },
          { name: 'New Contact', value: 'contact' },
        ],
      },
      {
        displayName: 'Form Name or ID',
        name: 'formId',
        description:
          'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
        type: 'options',
        default: '',
        required: true,
        typeOptions: { loadOptionsMethod: 'getForms' },
        displayOptions: { show: { event: ['submission'] } },
      },
    ],
  };

  methods = { loadOptions: { getForms: loadOptions('/forms') } };

  async poll(this: IPollFunctions) {
    const isForm = this.getNodeParameter('event') === 'submission';
    const path = isForm
      ? `/form/${resourceId(this.getNodeParameter('formId'))}/submissions`
      : '/email/contacts';
    const pageSize = isForm ? 25 : 100;
    const manual = this.getMode() === 'manual';
    const state = this.getWorkflowStaticData('node');
    const source = `${this.getNode().credentials?.[credentialType(this)]?.id}:${path}`;
    const previous = state.cursor as Cursor | undefined;
    const cursor = previous?.source === source ? previous : undefined;
    const seen = new Set(cursor?.ids);
    const items: IDataObject[] = [];
    let newest = cursor?.timestamp ?? 0;
    const newestIds = new Set(cursor?.ids);

    // Both endpoints page newest first. Collect the entire timestamp boundary
    // before advancing so simultaneous submissions can arrive on separate pages.
    for (let page = 0; ; page++) {
      const rows = await list(this, path, {
        page,
        limit: manual ? 1 : pageSize,
      });
      let reachedOlder = false;
      for (const row of rows) {
        const id = resourceId(row._id);
        const timestamp = Date.parse(String(row.createdAt));
        if (!Number.isFinite(timestamp))
          throw new NodeOperationError(
            this.getNode(),
            'Missing FunnelCockpit creation date.',
          );
        const item = isForm ? row : { ...row, contactId: id };
        if (manual) return [[{ json: item }]];

        if (timestamp < (cursor?.timestamp ?? newest)) {
          reachedOlder = true;
          break;
        }
        if (timestamp > newest) {
          newest = timestamp;
          newestIds.clear();
        }
        if (timestamp === newest) newestIds.add(id);
        if (cursor && !seen.has(id)) items.push(item);
        seen.add(id);
      }
      if (manual) return null;
      if (reachedOlder || rows.length < pageSize) break;
    }

    state.cursor = { source, timestamp: newest, ids: [...newestIds] };
    return items.length ? [items.reverse().map((json) => ({ json }))] : null;
  }
}
