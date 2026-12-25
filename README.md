# FunnelCockpit for n8n

Turn [FunnelCockpit](https://funnelcockpit.com/) form submissions into CRM contacts and apply email tags from an n8n workflow. You can also start a workflow when a contact is created, find a contact by email, or remove a tag.

## Installation

On self-hosted n8n, open **Settings → Community nodes → Install** and enter `@funnelcockpit/n8n-nodes-funnelcockpit`. Follow the [n8n community node installation guide](https://docs.n8n.io/integrations/community-nodes/installation-and-management/). This package uses the n8n HTTP and credential helpers and has no runtime dependencies.

### Moving from the unscoped package

If you already use `n8n-nodes-funnelcockpit`, back up your workflows before switching. The two packages register the same credentials, so install only one at a time. In exported workflow JSON, replace the node type prefix `n8n-nodes-funnelcockpit.` with `@funnelcockpit/n8n-nodes-funnelcockpit.`. Import the updated workflows, check credentials and test before activation. A new trigger starts with a fresh polling baseline.

## Credentials

Both nodes use the same credentials. Your FunnelCockpit account needs access to the features used by the workflow.

**Private API Key** is the default. Copy the private key from [FunnelCockpit API settings](https://app.funnelcockpit.com/settings/api) into an n8n credential without a Bearer prefix. Never put secrets in workflow parameters. Only the owner's private API key permits privileged tag assignments.

**OAuth2** requires FunnelCockpit Partner Apps and API support for OAuth writes. These features are not generally available yet. Use a private API key if you do not have Partner Apps access.

For accounts with Partner Apps access, register the exact n8n HTTPS callback URL on a public PKCE client. Enable `forms:read`, `contacts:read`, `crm:read`, `crm:write`, `email_tags:read` and `email_tags:write`. Enter the client ID in n8n and select **Connect my account**. n8n requests `offline_access` to refresh tokens. No client secret is needed.

## Example workflow

Import [Form submission to tagged CRM contact](https://github.com/funnelcockpit/n8n-nodes-funnelcockpit/blob/main/examples/form-to-crm.json) into n8n. The example is inactive and contains no credentials or account IDs.

1. In **New form submission**, choose a form with submission storage enabled. Test the trigger to read the latest saved submission.
2. In **Create or Update**, choose your CRM and map the email field. The example uses `fields.field0`. Check the actual key against `fieldNames` in your sample.
3. In **Add email tag**, choose a regular tag. The node uses the contact ID from the previous step. Review the tag configuration and verify the recipient's consent before executing this action. Tag changes can trigger automation or send email.

Select the same credentials on all three nodes. Once active, the example polls every five minutes. The first scheduled poll establishes a baseline. Later polls return new records in chronological order. A manual sample leaves the scheduled cursor unchanged.

## Other operations

- **New Contact** starts a workflow for newly created contacts across the account.
- **Find Contact by Email** returns `found: false` for a miss. Check this value before passing a contact ID to a tag action.
- **Remove Email Tag** removes the assignment and leaves the tag itself intact.

## Development

Run `npm ci`, `npm run build` and `npm run typecheck` with Node.js 24. The offline workflow tests use Bun and run with `npm test`.

## License

[MIT](https://github.com/funnelcockpit/n8n-nodes-funnelcockpit/blob/main/LICENSE)
