import { useCallback, useEffect, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom-v5-compat';

import { t } from '@grafana/i18n';
import { isFetchError, reportInteraction } from '@grafana/runtime';
import { Alert, Button, Combobox, Field, RadioButtonGroup, Stack } from '@grafana/ui';
import { type Connection, useGetFrontendSettingsQuery } from 'app/api/clients/provisioning/v0alpha1';
import { extractErrorMessage } from 'app/api/utils';
import { FormPrompt } from 'app/core/components/FormPrompt/FormPrompt';

import { AppInstruction } from '../components/Shared/AppInstruction';
import { ConnectionBaseFields } from '../components/Shared/ConnectionBaseFields';
import { GitHubConnectionFields } from '../components/Shared/GitHubConnectionFields';
import { OAuthConnectionFields } from '../components/Shared/OAuthConnectionFields';
import { WebhookDisabledField } from '../components/Shared/WebhookDisabledField';
import { CONNECTIONS_TAB_URL } from '../constants';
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
import { connectionProviderType, isOAuthConnectionType } from '../utils/connectionOAuth';
import { extractFormErrors, getConnectionFormErrors, setConnectionFormErrors } from '../utils/getFormErrors';

import { DeleteConnectionButton } from './DeleteConnectionButton';

/* eslint-disable @grafana/i18n/no-untranslated-strings */
const PROVIDER_OPTIONS: Array<{
  value: ConnectionProvider;
  label: string;
  requiredType?: 'githubEnterprise' | 'gitlab' | 'bitbucket';
}> = [
  { value: 'github', label: 'GitHub' },
  { value: 'githubEnterprise', label: 'GitHub Enterprise', requiredType: 'githubEnterprise' },
  { value: 'gitlab', label: 'GitLab', requiredType: 'gitlab' },
  { value: 'bitbucket', label: 'Bitbucket', requiredType: 'bitbucket' },
];
/* eslint-enable @grafana/i18n/no-untranslated-strings */

interface ConnectionFormProps {
  data?: Connection;
}

export function ConnectionForm({ data }: ConnectionFormProps) {
  const connectionName = data?.metadata?.name;
  const isEdit = Boolean(connectionName);
  const privateKey = data?.secure?.privateKey;
  const [submitData, request] = useCreateOrUpdateConnection(connectionName);
  const navigate = useNavigate();
  const invalidateConnectionList = useInvalidateConnectionList();

  const { data: frontendSettings } = useGetFrontendSettingsQuery();
  const availableTypes = frontendSettings?.availableRepositoryTypes ?? [];
  const providerOptions = PROVIDER_OPTIONS.filter(
    (option) => !option.requiredType || availableTypes.includes(option.requiredType)
  );

  const formMethods = useForm<ConnectionFormData>({
    defaultValues: getConnectionFormDefaults(data?.spec?.type, data),
  });

  const {
    handleSubmit,
    reset,
    register,
    watch,
    setValue,
    formState: { isDirty, errors },
    getValues,
    setError,
  } = formMethods;

  const selectedType = watch('type');
  const selectedProvider = connectionProviderType(selectedType) ?? 'github';
  const selectedKind = isOAuthConnectionType(selectedType) ? 'oauth' : 'app';
  const [submitError, setSubmitError] = useState<string>();
  const reauthorizeRef = useRef(false);
  const saveHandledRef = useRef(false);
  const navigateOnCompleteRef = useRef(false);

  const { openTab, closeTab, authorize, cancel } = useOAuthAuthorization((_name, error) => {
    if (error) {
      setSubmitError(error);
      return;
    }
    if (navigateOnCompleteRef.current) {
      navigate(CONNECTIONS_TAB_URL);
      return;
    }
    invalidateConnectionList();
  });

  const redirectToAuthorize = useCallback(
    (name: string, formData: ConnectionFormData, navigateOnComplete: boolean) => {
      if (!isOAuthConnectionType(formData.type) || !formData.clientID) {
        closeTab();
        return;
      }
      navigateOnCompleteRef.current = navigateOnComplete;
      authorize({ type: formData.type, clientID: formData.clientID, name, serverUrl: formData.serverUrl });
    },
    [authorize, closeTab]
  );

  // OAuth app connections need the user to authorize the app before tokens can be issued
  const needsAuthorization = useCallback(
    (form: ConnectionFormData) =>
      isOAuthConnectionType(form.type) &&
      (!isEdit ||
        Boolean(form.clientSecret) ||
        form.clientID !== data?.spec?.oauth?.clientID ||
        reauthorizeRef.current),
    [isEdit, data?.spec?.oauth?.clientID]
  );

  useEffect(() => {
    if (request.isError) {
      closeTab();
    }
  }, [request.isError, closeTab]);

  useEffect(() => {
    if (request.isSuccess && !saveHandledRef.current) {
      saveHandledRef.current = true;
      const formData = getValues();

      reportInteraction('grafana_provisioning_connection_saved', {
        connectionName: connectionName ?? 'unknown',
        connectionType: formData.type,
      });

      reset(formData);

      if (needsAuthorization(formData)) {
        const name = connectionName ?? request.data?.metadata?.name;
        if (name && formData.clientID) {
          const navigateOnComplete = !reauthorizeRef.current;
          reauthorizeRef.current = false;
          redirectToAuthorize(name, formData, navigateOnComplete);
          return;
        }
      }

      closeTab();
      // use timeout to ensure the form resets before navigating
      setTimeout(() => navigate(CONNECTIONS_TAB_URL), 300);
    }
  }, [
    request.isSuccess,
    request.data,
    reset,
    getValues,
    connectionName,
    navigate,
    needsAuthorization,
    redirectToAuthorize,
    closeTab,
  ]);

  useEffect(() => {
    if (isEdit && data?.status?.fieldErrors?.length) {
      const errors = getConnectionFormErrors(data.status.fieldErrors);
      for (const [field, errorMessage] of errors) {
        setError(field, errorMessage);
      }
    }
  }, [isEdit, data?.status?.fieldErrors, setError]);

  const readyCondition = data?.status?.conditions?.find((c) => c.type === 'Ready');
  const needsReauthorization =
    isEdit &&
    isOAuthConnectionType(data?.spec?.type) &&
    readyCondition?.status === 'False' &&
    readyCondition?.reason === 'AuthenticationFailed';

  const handleReauthorize = () => {
    if (isDirty) {
      reauthorizeRef.current = true;
      handleSubmit(onSubmit)();
      return;
    }
    if (connectionName) {
      redirectToAuthorize(connectionName, getValues(), false);
    }
  };

  const onSubmit = async (form: ConnectionFormData) => {
    setSubmitError(undefined);
    cancel();
    saveHandledRef.current = false;

    if (needsAuthorization(form)) {
      openTab();
    }

    try {
      await submitData(connectionSpecFromForm(form), form.privateKey, form.clientSecret);
    } catch (err) {
      closeTab();
      if (setConnectionFormErrors(err, setError)) {
        return;
      }

      // Show unmapped error details as a top-level form error
      if (isFetchError(err)) {
        const detail = extractFormErrors(err.data).find((e) => e.detail)?.detail;
        if (detail) {
          setSubmitError(detail);
          return;
        }
      }

      setSubmitError(
        extractErrorMessage(err) || t('provisioning.connection-form.error-submit', 'Failed to save connection')
      );
    }
  };

  return (
    <FormProvider {...formMethods}>
      <form onSubmit={handleSubmit(onSubmit)} style={{ maxWidth: 700 }}>
        <FormPrompt onDiscard={reset} confirmRedirect={isDirty} />
        <Stack direction="column" gap={2}>
          {submitError && <Alert severity="error" title={submitError} />}
          {needsReauthorization && (
            <Alert
              severity="warning"
              title={t('provisioning.connection-form.reauthorize-title', 'Authorization rejected')}
              buttonContent={t('provisioning.connection-form.reauthorize-button', 'Reauthorize')}
              onRemove={handleReauthorize}
            >
              {readyCondition?.message ||
                t(
                  'provisioning.connection-form.reauthorize-body',
                  'The provider rejected the connection credentials. Reauthorize to restore access.'
                )}
            </Alert>
          )}
          <Field
            noMargin
            htmlFor="type"
            label={t('provisioning.connection-form.label-provider', 'Provider')}
            description={t('provisioning.connection-form.description-provider', 'Select the provider type')}
          >
            <Combobox
              id="type"
              disabled={isEdit || providerOptions.length <= 1}
              options={providerOptions}
              value={selectedProvider}
              onChange={(option) => {
                if (option?.value) {
                  setValue('type', toConnectionType(option.value, selectedKind), { shouldDirty: true });
                }
              }}
            />
          </Field>

          <ConnectionBaseFields required={!isEdit} type={selectedType} />

          {(selectedProvider === 'github' || selectedProvider === 'githubEnterprise') && (
            <Field noMargin label={t('provisioning.wizard.github-app-kind-label', 'App type')}>
              <RadioButtonGroup<'app' | 'oauth'>
                disabled={isEdit}
                options={[
                  { value: 'app', label: t('provisioning.wizard.github-app-kind-app', 'GitHub App') },
                  { value: 'oauth', label: t('provisioning.wizard.github-app-kind-oauth', 'OAuth App') },
                ]}
                value={selectedKind}
                onChange={(kind) => setValue('type', toConnectionType(selectedProvider, kind), { shouldDirty: true })}
              />
            </Field>
          )}

          <AppInstruction type={selectedType} />

          {(selectedType === 'github' || selectedType === 'githubEnterprise') && (
            <GitHubConnectionFields required={!isEdit} privateKeyConfigured={Boolean(privateKey)} />
          )}

          {isOAuthConnectionType(selectedType) && (
            <OAuthConnectionFields
              required={!isEdit}
              clientSecretConfigured={Boolean(data?.secure?.clientSecret)}
              type={selectedType}
            />
          )}

          <WebhookDisabledField
            registration={register('webhookDisabled')}
            invalid={!!errors.webhookDisabled}
            error={errors.webhookDisabled?.message}
          />

          <Stack gap={2}>
            <Button type="submit" disabled={request.isLoading}>
              {request.isLoading
                ? t('provisioning.connection-form.button-saving', 'Saving...')
                : t('provisioning.connection-form.button-save', 'Save')}
            </Button>
            {connectionName && data && <DeleteConnectionButton name={connectionName} connection={data} />}
          </Stack>
        </Stack>
      </form>
    </FormProvider>
  );
}
