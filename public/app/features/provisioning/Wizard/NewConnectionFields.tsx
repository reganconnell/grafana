import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';

import { Trans, t } from '@grafana/i18n';
import { Alert, Button, LoadingPlaceholder, Stack } from '@grafana/ui';
import { extractErrorMessage } from 'app/api/utils';

import { AppInstruction } from '../components/Shared/AppInstruction';
import { ConnectionBaseFields } from '../components/Shared/ConnectionBaseFields';
import { GitHubConnectionFields } from '../components/Shared/GitHubConnectionFields';
import { OAuthConnectionFields } from '../components/Shared/OAuthConnectionFields';
import { WebhookDisabledField } from '../components/Shared/WebhookDisabledField';
import { useInvalidateConnectionList } from '../hooks/useConnectionList';
import { useCreateOrUpdateConnection } from '../hooks/useCreateOrUpdateConnection';
import { useOAuthAuthorization } from '../hooks/useOAuthAuthorization';
import { type ConnectionFormData } from '../types';
import {
  type ConnectionProvider,
  connectionSpecFromForm,
  getConnectionFormDefaults,
  toConnectionType,
} from '../utils/connectionData';
import { isOAuthConnectionType } from '../utils/connectionOAuth';
import { setConnectionFormErrors } from '../utils/getFormErrors';

import { useStepStatus } from './StepStatusContext';
import { type ConnectionCreationResult } from './types';

interface NewConnectionFieldsProps {
  provider: ConnectionProvider;
  kind: 'app' | 'oauth';
  onAuthorized: (connectionName: string) => void;
  /** Reports the creation result for the GitHub App kind */
  onGitHubAppSubmit?: (result: ConnectionCreationResult) => void;
}

export function NewConnectionFields({ provider, kind, onAuthorized, onGitHubAppSubmit }: NewConnectionFieldsProps) {
  const type = toConnectionType(provider, kind);
  const credentialForm = useForm<ConnectionFormData>({
    defaultValues: getConnectionFormDefaults(type),
  });
  const [createConnection, request] = useCreateOrUpdateConnection();
  const invalidateConnectionList = useInvalidateConnectionList();
  const { setStepStatusInfo } = useStepStatus();
  const [submitError, setSubmitError] = useState<string>();

  const { openTab, closeTab, authorize, cancel, isPending } = useOAuthAuthorization((name, error) => {
    if (error) {
      setSubmitError(error);
      return;
    }
    invalidateConnectionList();
    onAuthorized(name);
  });

  const handleCreateGitHubApp = async () => {
    // Reset any existing step errors
    setStepStatusInfo({ status: 'idle' });
    const defaultErrorMessage = t(
      'provisioning.wizard.github-app-creation-default-error',
      'Failed to create connection'
    );
    if (!(await credentialForm.trigger())) {
      onGitHubAppSubmit?.({ success: false, error: defaultErrorMessage });
      return;
    }

    const form = credentialForm.getValues();
    try {
      const result = await createConnection(connectionSpecFromForm(form), form.privateKey);
      if (result.data?.metadata?.name) {
        credentialForm.reset();
        onGitHubAppSubmit?.({ success: true, connectionName: result.data.metadata.name });
        return;
      } else if (result.error) {
        if (setConnectionFormErrors(result.error, credentialForm.setError)) {
          return;
        }
        onGitHubAppSubmit?.({ success: false, error: extractErrorMessage(result.error) || defaultErrorMessage });
      }
    } catch (error) {
      if (setConnectionFormErrors(error, credentialForm.setError)) {
        return;
      }
      onGitHubAppSubmit?.({ success: false, error: extractErrorMessage(error) || defaultErrorMessage });
    }
  };

  const handleCreateOAuthApp = async () => {
    setSubmitError(undefined);
    openTab();

    if (!(await credentialForm.trigger())) {
      closeTab();
      return;
    }

    const form = credentialForm.getValues();
    try {
      const result = await createConnection(connectionSpecFromForm(form), undefined, form.clientSecret);
      const name = result.data?.metadata?.name;
      if (name && form.clientID && isOAuthConnectionType(form.type)) {
        authorize({ type: form.type, clientID: form.clientID, name, serverUrl: form.serverUrl });
        return;
      }
      closeTab();
      if (result.error && !setConnectionFormErrors(result.error, credentialForm.setError)) {
        setSubmitError(extractErrorMessage(result.error));
      }
    } catch (error) {
      closeTab();
      if (!setConnectionFormErrors(error, credentialForm.setError)) {
        setSubmitError(
          extractErrorMessage(error) ||
            t('provisioning.wizard.oauth-app-creation-default-error', 'Failed to create connection')
        );
      }
    }
  };

  if (isPending) {
    return (
      <Stack direction="column" gap={2}>
        <LoadingPlaceholder
          text={t('provisioning.wizard.oauth-app-waiting', 'Waiting for authorization in the other tab...')}
        />
        <Stack>
          <Button variant="secondary" onClick={cancel}>
            <Trans i18nKey="provisioning.wizard.oauth-app-waiting-cancel">Cancel</Trans>
          </Button>
        </Stack>
      </Stack>
    );
  }

  return (
    <FormProvider {...credentialForm}>
      <Stack direction="column" gap={2}>
        {submitError && <Alert severity="error" title={submitError} />}
        <AppInstruction type={type} />
        <ConnectionBaseFields required type={type} />

        {isOAuthConnectionType(type) ? (
          <OAuthConnectionFields
            required
            type={type}
            onNewConnectionCreation={handleCreateOAuthApp}
            isCreating={request.isLoading}
          />
        ) : (
          <GitHubConnectionFields
            required
            onNewConnectionCreation={handleCreateGitHubApp}
            isCreating={request.isLoading}
          />
        )}

        <WebhookDisabledField
          registration={credentialForm.register('webhookDisabled')}
          invalid={!!credentialForm.formState.errors.webhookDisabled}
          error={credentialForm.formState.errors.webhookDisabled?.message}
        />
      </Stack>
    </FormProvider>
  );
}
