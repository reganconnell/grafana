import { css } from '@emotion/css';
import { useEffect } from 'react';
import { Controller, useFormContext } from 'react-hook-form';

import { type GrafanaTheme2 } from '@grafana/data';
import { Trans, t } from '@grafana/i18n';
import { Alert, Field, RadioButtonGroup, Stack, useStyles2 } from '@grafana/ui';
import { extractErrorMessage } from 'app/api/utils';

import { useConnectionOptions } from '../hooks/useConnectionOptions';

import { NewConnectionFields } from './NewConnectionFields';
import { ConnectionSelect } from './components/ConnectionSelect';
import { type ConnectionCreationResult, type GitHubBasedConnectionType, type WizardFormData } from './types';

interface GitHubAppFieldsProps {
  connectionType: GitHubBasedConnectionType;
  kind: 'app' | 'oauth';
  onGitHubAppSubmit: (result: ConnectionCreationResult) => void;
}

export function GitHubAppFields({ connectionType, kind, onGitHubAppSubmit }: GitHubAppFieldsProps) {
  const styles = useStyles2(getStyles);
  const {
    control,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<WizardFormData>();

  const oauthType = connectionType === 'githubEnterprise' ? 'githubEnterpriseOAuth' : 'githubOAuth';
  const {
    options: connectionOptions,
    isLoading,
    connections: githubConnections,
    error: connectionListError,
  } = useConnectionOptions(true, kind === 'oauth' ? oauthType : connectionType);

  const hasNoConnections = !isLoading && !connectionListError && githubConnections.length === 0;

  useEffect(() => {
    if (hasNoConnections) {
      setValue('githubAppMode', 'new');
    }
  }, [hasNoConnections, setValue]);

  const githubAppMode = watch('githubAppMode');

  return (
    <Stack direction="column" gap={2}>
      <Field noMargin label={t('provisioning.wizard.app-mode-label', 'App configuration')}>
        <Controller
          name="githubAppMode"
          control={control}
          // RadioButtonGroup doesn't support refs, so we need to remove it from fields
          render={({ field: { ref, onChange, ...field } }) => (
            <RadioButtonGroup
              className={styles.appModeRadios}
              options={[
                {
                  value: 'existing',
                  label: t('provisioning.wizard.github-app-mode-existing', 'Choose an existing app'),
                },
                {
                  value: 'new',
                  label: t('provisioning.wizard.github-app-mode-new', 'Connect to a new app'),
                },
              ]}
              onChange={onChange}
              {...field}
            />
          )}
        />
      </Field>

      {errors?.githubApp?.connectionName?.message && (
        <Alert severity="error" title={errors.githubApp.connectionName.message} />
      )}

      {githubAppMode === 'existing' && (
        <Stack direction="column" gap={2}>
          {connectionListError ? (
            <Alert
              severity="error"
              title={t('provisioning.wizard.github-app-error-loading', 'Failed to load connections')}
            >
              {extractErrorMessage(connectionListError)}
            </Alert>
          ) : null}
          {hasNoConnections && (
            <Alert
              severity="info"
              title={t('provisioning.wizard.github-app-no-connections', 'No GitHub connections found')}
            >
              <Trans i18nKey="provisioning.wizard.github-app-no-connections-message">
                You don&apos;t have any existing GitHub app connections. Please select &quot;Connect to a new app&quot;
                to create one.
              </Trans>
            </Alert>
          )}
          {githubConnections.length > 0 && (
            <ConnectionSelect
              options={connectionOptions}
              isLoading={isLoading}
              placeholder={t('provisioning.wizard.select-connection', 'Select a connection')}
              required={
                githubAppMode === 'existing' &&
                t('provisioning.wizard.github-app-error-required', 'Connection is required')
              }
            />
          )}
        </Stack>
      )}

      {githubAppMode === 'new' && (
        <NewConnectionFields
          provider={connectionType}
          kind={kind}
          onGitHubAppSubmit={onGitHubAppSubmit}
          onAuthorized={(name) => onGitHubAppSubmit({ success: true, connectionName: name })}
        />
      )}
    </Stack>
  );
}

const getStyles = (_theme: GrafanaTheme2) => ({
  appModeRadios: css({
    maxWidth: '100%',
    overflowX: 'auto',
  }),
});
