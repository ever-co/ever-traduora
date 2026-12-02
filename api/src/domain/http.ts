import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsHexColor,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  Validate,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { InviteStatus } from '../entity/invite.entity';
import { OrganizationPlanCode, OrganizationRole, OrganizationStatus } from './organization-actions';
import { ProjectRole } from '../entity/project-user.entity';
import { IsNotOnlyWhitespace } from '../validators/IsNotOnlyWhitespace';
import { IsValidLabel } from '../validators/IsValidLabel';

export interface JwtPayload {
  sub: string;
  type: string;
  // Session version of the user when the token was issued; tokens from before versions existed have none (0)
  sv?: number;
  // Only on client tokens: short hash of the client's stored secret when the token was issued (see clientSecretHash).
  // Rotating the secret changes it, which ends the tokens issued before. Client tokens without it are refused.
  sh?: string;
  // Only on tokens of a sign-in with an OpenID Connect provider (e.g. Ever ID): the provider's session, which a
  // back-channel logout ends, and the token's own id. Tokens of other sign-ins have neither.
  sid?: string;
  jti?: string;
}

export enum GrantType {
  Password = 'password',
  ClientCredentials = 'client_credentials',
  // TODO: is this part of the oauth2 spec? Investigate alternatives for authenticating tokens
  Provider = 'provider',
}

export class NewUserDTO {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  accessToken: string;
}

export class UserInfoDTO {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ description: 'Whether the owner confirmed this email, e.g. through the link emailed at signup' })
  emailVerified: boolean;

  @ApiPropertyOptional({
    description: 'GET /users/me: what the account must still do before the app works for it (confirm the email, accept the current terms), or null',
    enum: ['email_not_verified', 'terms_not_accepted'],
    nullable: true,
  })
  pending?: 'email_not_verified' | 'terms_not_accepted' | null;
}

export class AccessTokenDTO {
  @ApiProperty()
  access_token: string;
  @ApiProperty()
  expires_in: string;
  @ApiProperty()
  token_type: string;
}

export class ImportTermsDTO {
  @ApiProperty()
  added: number;
  @ApiProperty()
  skipped: number;
}

export class ImportTranslationsDTO {
  @ApiProperty()
  upserted: number;
}

export class ImportFileDTO {
  @ApiProperty()
  terms: ImportTermsDTO;

  @ApiProperty()
  translations: ImportTranslationsDTO;
}

export class LocaleDTO {
  @ApiProperty()
  code: string;
  @ApiProperty()
  language: string;
  @ApiProperty()
  region: string;
}

export class AccessDatesDTO {
  @ApiProperty()
  created: string;
  @ApiProperty()
  modified: string;
}

export class ProjectDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  name: string;
  @ApiProperty()
  description: string;
  @ApiProperty()
  localesCount: number;
  @ApiProperty()
  termsCount: number;
  @ApiProperty({ enum: ProjectRole })
  role: ProjectRole;
  @ApiProperty({ description: 'The organization the project belongs to' })
  organizationId: string;
  @ApiProperty()
  date: AccessDatesDTO;
}

export class ProjectPlanDTO {
  @ApiProperty()
  code: string;
  @ApiProperty()
  name: string;
  @ApiProperty()
  maxStrings: number;
  @ApiProperty()
  date: AccessDatesDTO;
}

export class ProjectUserDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  name: string;
  @ApiProperty()
  email: string;
  @ApiProperty({ enum: ProjectRole })
  role: ProjectRole;
}

export class ProjectInviteDto {
  @ApiProperty()
  id: string;
  @ApiProperty({ enum: InviteStatus })
  status: InviteStatus;
  @ApiProperty()
  email: string;
  @ApiProperty({ enum: ProjectRole })
  role: ProjectRole;
}

export class ProjectInviteCreatedDto extends ProjectInviteDto {
  @ApiProperty({ description: 'Sign-up link for the invitee, also sent by email. Share it only with the invited person.' })
  inviteUrl: string;
}

export class ProjectInviteAddedUserDto {
  @ApiProperty()
  userId: string;
  @ApiProperty()
  name: string;
  @ApiProperty()
  email: string;
  @ApiProperty({ enum: ProjectRole })
  role: ProjectRole;
}

export class ProjectTermDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  value: string;
  @ApiProperty({
    nullable: true,
  })
  context: string | null;
  @ApiProperty()
  labels: ProjectLabelDTO[];
  @ApiProperty()
  date: AccessDatesDTO;
}

export class ProjectLabelDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  value: string;
  @ApiProperty()
  color: string;
}

export class ProjectStatsDTO {
  @ApiProperty()
  progress: number;
  @ApiProperty()
  translated: number;
  @ApiProperty()
  total: number;
  @ApiProperty()
  terms: number;
  @ApiProperty()
  locales: number;
}

export class ProjectLocaleStatsDTO {
  @ApiProperty()
  progress: number;
  @ApiProperty()
  translated: number;
  @ApiProperty()
  total: number;
}

export class GetProjectStatsDTO {
  @ApiProperty()
  projectStats: ProjectStatsDTO;
  @ApiProperty()
  localeStats: { [localeCode: string]: ProjectLocaleStatsDTO };
}

export class ProjectLocaleDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  locale: LocaleDTO;
  @ApiProperty()
  date: AccessDatesDTO;
}

export class TermTranslationDTO {
  @ApiProperty()
  termId: string;
  @ApiProperty()
  value: string;
  @ApiProperty()
  labels: ProjectLabelDTO[];
  @ApiProperty()
  date: AccessDatesDTO;
}

export class TranslationHistoryDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  termId: string;
  @ApiProperty({ description: 'The number of the change within the translation, 1 for the first; higher is newer' })
  revision: number;
  @ApiProperty({ description: 'The value before the change, empty when the term had no translation yet' })
  previousValue: string;
  @ApiProperty()
  value: string;
  @ApiPropertyOptional({ description: 'The user who made the change; absent for changes made with an API client or by a removed user' })
  user?: { id: string; name: string };
  @ApiProperty()
  date: Date;
}

export class ProjectActivityDTO extends TranslationHistoryDTO {
  @ApiProperty({ description: 'The term that was translated' })
  term: string;
  @ApiProperty({ description: 'The code of the locale the change was made in' })
  locale: string;
}

export class ProjectClientDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  name: string;
  @ApiProperty({ enum: ProjectRole })
  role: ProjectRole;
}

export class AuthProviderDTO {
  @ApiProperty()
  slug: string;
  @ApiProperty()
  clientId: string;
  @ApiProperty()
  url: string;
  @ApiProperty()
  redirectUrl: string;
  @ApiPropertyOptional({ description: 'Scopes to request (OpenID Connect providers only)' })
  scope?: string;
  @ApiPropertyOptional({ description: 'Whether the authorization request must use PKCE, state and nonce (OpenID Connect providers only)' })
  pkce?: boolean;
}

export class ProjectClientWithSecretDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  name: string;
  @ApiProperty({ enum: ProjectRole })
  role: ProjectRole;
  @ApiProperty()
  secret: string;
}

export abstract class ServiceApiResponse<A> {
  abstract get data(): A;
}

export class ListProjectClientsResponse extends ServiceApiResponse<ProjectClientDTO[]> {
  @ApiProperty({ type: ProjectClientDTO, isArray: true })
  data: ProjectClientDTO[];
}

export class ProjectClientResponse extends ServiceApiResponse<ProjectClientDTO> {
  @ApiProperty()
  data: ProjectClientDTO;
}

export class ProjectClientWithSecretResponse extends ServiceApiResponse<ProjectClientWithSecretDTO> {
  @ApiProperty()
  data: ProjectClientWithSecretDTO;
}

export class ProjectStatsResponse extends ServiceApiResponse<GetProjectStatsDTO> {
  @ApiProperty()
  data: GetProjectStatsDTO;
}

export class SignupResponse extends ServiceApiResponse<NewUserDTO> {
  @ApiProperty()
  data: NewUserDTO;
}

export class ListAuthProvidersResponse extends ServiceApiResponse<AuthProviderDTO[]> {
  @ApiProperty({ type: AuthProviderDTO, isArray: true })
  data: AuthProviderDTO[];
  @ApiProperty({ description: 'Whether the installation runs in SaaS mode (TR_SAAS_ENABLED): organizations are shown' })
  saas: boolean;
  @ApiPropertyOptional({ description: 'The Cloudflare Turnstile site key, when the bot check of sign-up and forgot-password is on' })
  turnstileSiteKey?: string;
  @ApiPropertyOptional({
    description: 'SaaS mode: the terms of service and privacy policy a sign-up accepts, each with its version and where to read it',
  })
  legal?: { terms: { version: string; url: string }; privacy: { version: string; url: string } };
}

export class ImportResponse extends ServiceApiResponse<ImportFileDTO> {
  @ApiProperty()
  data: ImportFileDTO;
}

export class UserInfoResponse extends ServiceApiResponse<UserInfoDTO> {
  @ApiProperty()
  data: UserInfoDTO;
}

export class ProjectResponse extends ServiceApiResponse<ProjectDTO> {
  @ApiProperty()
  data: ProjectDTO;
}

export class ProjectPlanResponse extends ServiceApiResponse<ProjectPlanDTO> {
  @ApiProperty()
  data: ProjectPlanDTO;
}

export class ListTermTranslatonsResponse extends ServiceApiResponse<TermTranslationDTO[]> {
  @ApiProperty({ type: TermTranslationDTO, isArray: true })
  data: TermTranslationDTO[];
}

export class ListTranslationHistoryResponse extends ServiceApiResponse<TranslationHistoryDTO[]> {
  @ApiProperty({ type: TranslationHistoryDTO, isArray: true })
  data: TranslationHistoryDTO[];
}

export class ListProjectActivityResponse extends ServiceApiResponse<ProjectActivityDTO[]> {
  @ApiProperty({ type: ProjectActivityDTO, isArray: true })
  data: ProjectActivityDTO[];
}

export class TermTranslatonResponse extends ServiceApiResponse<TermTranslationDTO> {
  @ApiProperty()
  data: TermTranslationDTO;
}

export class ListProjectsResponse extends ServiceApiResponse<ProjectDTO[]> {
  @ApiProperty({ type: ProjectDTO, isArray: true })
  data: ProjectDTO[];
}

export class ListProjectLocalesResponse extends ServiceApiResponse<ProjectLocaleDTO[]> {
  @ApiProperty({ type: ProjectLocaleDTO, isArray: true })
  data: ProjectLocaleDTO[];
}

export class ProjectLocaleResponse extends ServiceApiResponse<ProjectLocaleDTO> {
  @ApiProperty()
  data: ProjectLocaleDTO;
}

export class ProjectTermResponse extends ServiceApiResponse<ProjectTermDTO> {
  @ApiProperty()
  data: ProjectTermDTO;
}

export class ListProjectLabelsResponse extends ServiceApiResponse<ProjectLabelDTO[]> {
  @ApiProperty({ type: ProjectLabelDTO, isArray: true })
  data: ProjectLabelDTO[];
}

export class ProjectLabelResponse extends ServiceApiResponse<ProjectLabelDTO> {
  @ApiProperty()
  data: ProjectLabelDTO;
}

export class ListProjectTermsResponse extends ServiceApiResponse<ProjectTermDTO[]> {
  @ApiProperty({ type: ProjectTermDTO, isArray: true })
  data: ProjectTermDTO[];
}

export class ListLocalesResponse extends ServiceApiResponse<LocaleDTO[]> {
  @ApiProperty({ type: LocaleDTO, isArray: true })
  data: LocaleDTO[];
}

export class ListProjectUsersResponse extends ServiceApiResponse<ProjectUserDTO[]> {
  @ApiProperty({ type: ProjectUserDTO, isArray: true })
  data: ProjectUserDTO[];
}

export class ProjectUserResponse extends ServiceApiResponse<ProjectUserDTO> {
  @ApiProperty()
  data: ProjectUserDTO;
}

export class ListInviteUsersResponse extends ServiceApiResponse<ProjectInviteDto[]> {
  @ApiProperty({ type: ProjectInviteDto, isArray: true })
  data: ProjectInviteDto[];
}

export class ProjectInviteResponse extends ServiceApiResponse<ProjectInviteDto> {
  @ApiProperty()
  data: ProjectInviteDto;
}

export class ProjectInviteCreatedResponse extends ServiceApiResponse<ProjectInviteCreatedDto | ProjectInviteAddedUserDto> {
  @ApiProperty()
  data: ProjectInviteCreatedDto | ProjectInviteAddedUserDto;
}

export class SignupRequest {
  @ApiProperty({ minLength: 8, maxLength: 255 })
  @Length(2, 255)
  @Validate(IsNotOnlyWhitespace)
  name: string;

  @ApiProperty()
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 8, maxLength: 255 })
  @Length(8, 255)
  password: string;

  @ApiPropertyOptional({ description: 'Token from the invitation link, required when the email has a pending invitation' })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  inviteToken?: string;

  @ApiPropertyOptional({
    description: "SaaS mode: the name of the person's own organization, made unless an invitation makes them a member of one",
    minLength: 2,
    maxLength: 80,
  })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  @Validate(IsNotOnlyWhitespace)
  organizationName?: string;

  @ApiPropertyOptional({ description: 'The Cloudflare Turnstile token, required when the bot check is on (turnstileSiteKey of GET /auth/providers)' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  turnstileToken?: string;

  @ApiPropertyOptional({ description: 'SaaS mode: the version of the terms of service accepted (as listed by GET /auth/providers)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  termsVersion?: string;

  @ApiPropertyOptional({ description: 'SaaS mode: the version of the privacy policy accepted (as listed by GET /auth/providers)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  privacyVersion?: string;
}

export class AcceptInviteRequest {
  @ApiProperty({ description: 'Token from the invitation link' })
  @IsString()
  @Length(1, 255)
  inviteToken: string;
}

export class VerifyEmailRequest {
  @ApiProperty({ description: 'Token from the email verification link' })
  @IsString()
  @Length(1, 255)
  token: string;
}

export class VerifiedEmailDto {
  @ApiProperty()
  email: string;
  @ApiProperty()
  emailVerified: boolean;
}

export class VerifyEmailResponse extends ServiceApiResponse<VerifiedEmailDto> {
  @ApiProperty()
  data: VerifiedEmailDto;
}

export class AcceptedInviteDto {
  @ApiProperty()
  projectId: string;
  @ApiProperty({ enum: ProjectRole })
  role: ProjectRole;
}

export class AcceptInviteResponse extends ServiceApiResponse<AcceptedInviteDto> {
  @ApiProperty()
  data: AcceptedInviteDto;
}

// A provider slug, e.g. 'google' or 'everid'
const PROVIDER_SLUG = /^[a-z0-9-]{1,32}$/;

export class AuthenticateRequest {
  @ApiProperty({ enum: GrantType })
  @IsEnum(GrantType)
  grant_type: GrantType;

  // username & password
  @ApiPropertyOptional()
  @IsEmail()
  @IsOptional()
  username: string;

  @ApiPropertyOptional({ minLength: 8, maxLength: 255 })
  @Length(8, 255)
  @IsOptional()
  password: string;

  // client credentials
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  client_id: string;

  @Length(8, 255)
  @ApiPropertyOptional({ minLength: 8, maxLength: 255 })
  @IsOptional()
  client_secret: string;

  // provider
  @IsString()
  @IsOptional()
  code: string;

  @ApiPropertyOptional({ description: 'The sign-in provider; Google when absent' })
  @Matches(PROVIDER_SLUG)
  @IsOptional()
  provider?: string;

  @IsString()
  @MaxLength(2048)
  @IsOptional()
  state?: string;

  @IsString()
  @MaxLength(512)
  @IsOptional()
  nonce?: string;

  @Length(43, 128)
  @IsOptional()
  code_verifier?: string;
}

export class InviteUserRequest {
  @IsEmail()
  email: string;

  @IsEnum(ProjectRole)
  role: ProjectRole;
}

export class UpdateProjectUserRequest {
  @ApiProperty({ enum: ProjectRole })
  @IsEnum(ProjectRole)
  role: ProjectRole;
}

export class UpdateProjectInviteRequest {
  @IsEnum(ProjectRole)
  role: ProjectRole;
}

export class AddProjectClientRequest {
  @IsString()
  @Length(1, 255)
  @ApiProperty({ minLength: 1, maxLength: 255 })
  name: string;

  @ApiProperty({ enum: ProjectRole })
  @IsEnum(ProjectRole)
  role: ProjectRole;
}

export class UpdateProjectClientRequest {
  @ApiProperty({ enum: ProjectRole })
  @IsEnum(ProjectRole)
  role: ProjectRole;
}

export class UpdateUserDataRequest {
  @Length(2, 255)
  @ApiPropertyOptional({ minLength: 2, maxLength: 255 })
  @Validate(IsNotOnlyWhitespace)
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsEmail()
  @IsOptional()
  email?: string;
}

export class ForgotPasswordRequest {
  @IsEmail()
  @ApiProperty()
  email: string;

  @ApiPropertyOptional({ description: 'The Cloudflare Turnstile token, required when the bot check is on (turnstileSiteKey of GET /auth/providers)' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  turnstileToken?: string;
}

/** SaaS mode: the versions of the terms of service and privacy policy the person accepts, the ones in force. */
export class AcceptTermsRequest {
  @ApiProperty({ description: 'The version of the terms of service (as listed by GET /auth/providers)' })
  @IsString()
  @MaxLength(64)
  termsVersion: string;

  @ApiProperty({ description: 'The version of the privacy policy (as listed by GET /auth/providers)' })
  @IsString()
  @MaxLength(64)
  privacyVersion: string;
}

export class ChangePasswordRequest {
  @Length(8, 255)
  @ApiProperty({ minLength: 8, maxLength: 255 })
  oldPassword: string;

  @Length(8, 255)
  @ApiProperty({ minLength: 8, maxLength: 255 })
  newPassword: string;
}

export class ResetPasswordRequest {
  @IsEmail()
  @ApiProperty()
  email: string;

  @IsNotEmpty()
  @ApiProperty()
  token: string;

  @Length(8, 255)
  @ApiProperty({ minLength: 8, maxLength: 255 })
  newPassword: string;
}

export class CreateProjectRequest {
  @Length(1, 255)
  @ApiProperty({ minLength: 1, maxLength: 255 })
  @Validate(IsNotOnlyWhitespace)
  name: string;

  @IsOptional()
  @Length(0, 255)
  @ApiPropertyOptional({ minLength: 0, maxLength: 255 })
  description: string;

  @IsOptional()
  @IsString()
  @Length(1, 64)
  @ApiPropertyOptional({
    description:
      'The organization to create the project in. Without it: the default organization (single-tenant mode), or the ' +
      `caller's own organization (SaaS mode)`,
  })
  organizationId?: string;
}

export class UpdateProjectRequest {
  @ApiPropertyOptional({ minLength: 1, maxLength: 255 })
  @IsOptional()
  @Length(1, 255)
  @Validate(IsNotOnlyWhitespace)
  name: string | undefined;

  @ApiPropertyOptional({ minLength: 0, maxLength: 255 })
  @IsOptional()
  @Length(0, 255)
  description: string | undefined;
}

export class AddLabelRequest {
  @ApiProperty({ minLength: 1, maxLength: 255 })
  @Length(1, 255)
  @Validate(IsValidLabel)
  value: string;

  @ApiProperty({ minLength: 7, maxLength: 7 })
  @Length(7, 7)
  @Validate(IsHexColor)
  color: string;
}

export class UpdateLabelRequest {
  @ApiProperty({ minLength: 1, maxLength: 255 })
  @Length(1, 255)
  @Validate(IsValidLabel)
  value: string;

  @ApiProperty({ minLength: 7, maxLength: 7 })
  @Length(7, 7)
  @Validate(IsHexColor)
  color: string;
}

export class AddTermRequest {
  @ApiProperty({ minLength: 1, maxLength: 255 })
  @Length(1, 255)
  @Validate(IsNotOnlyWhitespace)
  value: string;

  @ApiPropertyOptional({ minLength: 0, maxLength: 1000 })
  @IsOptional()
  @Length(0, 1000)
  context: string | undefined;
}

export class UpdateTermRequest {
  @ApiProperty({ minLength: 1, maxLength: 255 })
  @Length(1, 255)
  @Validate(IsNotOnlyWhitespace)
  value: string;

  @ApiPropertyOptional({ minLength: 0, maxLength: 1000 })
  @IsOptional()
  @Length(0, 1000)
  context: string | undefined;
}

export class AddLocaleRequest {
  @ApiProperty({ minLength: 2, maxLength: 16 })
  @Length(2, 16)
  code: string;
}

export class UpdateProjectPlanRequest {
  @IsNotEmpty()
  @ApiProperty()
  planId: string;
}

export class UpdateTranslationRequest {
  // A string: any other value would reach the database driver, which can fail on it (an object does on SQLite) with 500
  @IsString()
  @IsNotEmpty()
  @ApiProperty()
  termId: string;

  @Length(0, 8192)
  @ApiProperty({ minLength: 0, maxLength: 8192 })
  value: string;
}

export enum ImportExportFormat {
  AndroidXml = 'androidxml',
  Csv = 'csv',
  Xliff12 = 'xliff12',
  JsonFlat = 'jsonflat',
  JsonNested = 'jsonnested',
  YamlFlat = 'yamlflat',
  YamlNested = 'yamlnested',
  Properties = 'properties',
  Gettext = 'po',
  Strings = 'strings',
  Php = 'php',
  ResX = 'resx',
  Arb = 'arb',
}

export class ExportQuery {
  @Length(2, 16)
  @ApiProperty({ minLength: 2, maxLength: 16 })
  locale: string;

  @Length(2, 16)
  @ApiProperty({ minLength: 2, maxLength: 16 })
  @IsOptional()
  fallbackLocale: string;

  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  @ApiProperty()
  @IsOptional()
  untranslated: boolean;

  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  @ApiPropertyOptional({
    description:
      'Leave out the terms that have no translation (after the fallback locale is applied), instead of exporting them with an empty value, so that an app falls back to another language at runtime. Cannot be combined with untranslated=true. Default false.',
  })
  @IsOptional()
  translatedOnly?: boolean;

  @IsUUID()
  @ApiPropertyOptional({
    description: 'Export only the terms that carry this label of the project (e.g. the strings of one feature). Absent exports every term.',
  })
  @IsOptional()
  labelId?: string;

  @IsEnum(ImportExportFormat)
  @ApiProperty({ enum: ImportExportFormat })
  format: ImportExportFormat;
}

/** A query flag as a boolean: 'true' or 'false' (or the booleans themselves); any other value stays as it is, for validation to refuse */
function toBooleanFlag({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === true) {
    return true;
  }
  if (value === 'false' || value === false) {
    return false;
  }
  return value;
}

export class ImportQuery {
  @Length(2, 16)
  @ApiProperty({ minLength: 2, maxLength: 16 })
  locale: string;

  @IsEnum(ImportExportFormat)
  @ApiProperty({ enum: ImportExportFormat })
  format: ImportExportFormat;

  @IsBoolean()
  @Transform(toBooleanFlag)
  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description:
      'When false, translations that already have a value in this locale are kept, and only empty or missing ones are filled from the file; terms are still added. Absent or true replaces the stored values.',
  })
  @IsOptional()
  overwrite?: boolean;
}

export class ProviderSignInRequest {
  @ApiPropertyOptional({ description: 'The authorization code from the provider callback' })
  @IsString()
  @IsOptional()
  code: string;

  @ApiPropertyOptional({ description: 'The sign-in provider; Google when absent' })
  @Matches(PROVIDER_SLUG)
  @IsOptional()
  provider?: string;

  @ApiPropertyOptional({ description: 'The state of the authorization request (OpenID Connect providers)' })
  @IsString()
  @MaxLength(2048)
  @IsOptional()
  state?: string;

  @ApiPropertyOptional({ description: 'The nonce of the authorization request (OpenID Connect providers)' })
  @IsString()
  @MaxLength(512)
  @IsOptional()
  nonce?: string;

  @ApiPropertyOptional({ description: 'The PKCE code verifier of the authorization request (OpenID Connect providers)' })
  @Length(43, 128)
  @IsOptional()
  code_verifier?: string;
}

export class ProviderSignupConfirmRequest {
  @ApiProperty({ description: 'The sealed record from the signup_confirmation_required answer' })
  @IsString()
  @MaxLength(8192)
  pending: string;

  @ApiPropertyOptional({ description: 'Ids of the pending invitations to accept; none when absent', isArray: true, type: String })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @IsOptional()
  acceptInvites?: string[];

  @ApiPropertyOptional({ description: 'SaaS mode: the version of the terms of service accepted (as listed by GET /auth/providers)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  termsVersion?: string;

  @ApiPropertyOptional({ description: 'SaaS mode: the version of the privacy policy accepted (as listed by GET /auth/providers)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  privacyVersion?: string;
}

export class ConnectIdentityRequest {
  @ApiProperty({ description: 'The authorization code from the provider callback' })
  @IsString()
  @MaxLength(4096)
  code: string;

  @ApiPropertyOptional({ description: 'The sign-in provider; everid when absent' })
  @Matches(PROVIDER_SLUG)
  @IsOptional()
  provider?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(2048)
  @IsOptional()
  state?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(512)
  nonce: string;

  @ApiProperty()
  @Length(43, 128)
  code_verifier: string;
}

export class ConnectIdentityConfirmRequest {
  @ApiProperty({ description: 'The sealed record from the connect answer' })
  @IsString()
  @MaxLength(8192)
  pending: string;
}

export class BackchannelLogoutRequest {
  @ApiProperty({ description: 'The logout token posted by the OpenID Connect issuer' })
  @IsString()
  @MaxLength(16384)
  logout_token: string;
}

export class IdentityDTO {
  @ApiProperty()
  id: string;
  @ApiProperty({ description: 'The provider slug, e.g. everid' })
  provider: string;
  @ApiProperty({ description: "The provider's email when the identity was connected" })
  email: string;
  @ApiProperty({ enum: ['explicit', 'jit', 'provisioned'] })
  linkMethod: string;
  @ApiProperty()
  linkedAt: Date;
  @ApiPropertyOptional()
  lastLoginAt: Date | null;
}

export class ListIdentitiesResponse extends ServiceApiResponse<IdentityDTO[]> {
  @ApiProperty({ type: IdentityDTO, isArray: true })
  data: IdentityDTO[];
}

export class IdentityResponse extends ServiceApiResponse<IdentityDTO> {
  @ApiProperty()
  data: IdentityDTO;
}

export class ConnectEmailsDTO {
  @ApiProperty({ description: 'The email of the signed-in account' })
  account: string;
  @ApiProperty({ description: 'The email the provider reports' })
  everId: string;
}

export class ConnectIdentityDTO {
  @ApiProperty({ description: 'Sealed record to confirm the connection with' })
  pending: string;
  @ApiProperty()
  emails: ConnectEmailsDTO;
}

export class ConnectIdentityResponse extends ServiceApiResponse<ConnectIdentityDTO> {
  @ApiProperty()
  data: ConnectIdentityDTO;
}

export class OrganizationDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  name: string;
  @ApiProperty({ description: 'The organization in the web app addresses, /orgs/<slug>/...' })
  slug: string;
  @ApiProperty({ enum: OrganizationStatus })
  status: OrganizationStatus;
  @ApiProperty({ enum: OrganizationPlanCode })
  planCode: OrganizationPlanCode;
  @ApiProperty({ description: 'The organization of a single-tenant install, made for its existing data' })
  isDefault: boolean;
  @ApiProperty({ description: 'Whether the owner and the admins are implicit admins of every project of the organization' })
  adminsSeeAllProjects: boolean;
  @ApiProperty({ enum: OrganizationRole, description: "The caller's role" })
  role: OrganizationRole;
  @ApiProperty()
  date: AccessDatesDTO;
}

export class OrganizationResponse extends ServiceApiResponse<OrganizationDTO> {
  @ApiProperty()
  data: OrganizationDTO;
}

export class OrganizationPlanDTO {
  @ApiProperty({ enum: OrganizationPlanCode, description: 'The effective plan: Starter once a subscription lapsed (DESIGN §3.6)' })
  code: OrganizationPlanCode;
  @ApiProperty()
  name: string;
}

export class OrganizationSeatsDTO {
  @ApiProperty({ description: 'Members plus the people with a pending invitation who are not members yet' })
  used: number;
  @ApiProperty({ nullable: true, type: Number, description: 'Seats of the plan, with the extra seats bought; null is unlimited' })
  included: number | null;
}

export class OrganizationStringsDTO {
  @ApiProperty({ description: "The sum over the organization's projects of locales × terms" })
  used: number;
  @ApiProperty({ nullable: true, type: Number, description: 'null is unlimited' })
  limit: number | null;
}

export class OrganizationUsageDTO {
  @ApiProperty()
  plan: OrganizationPlanDTO;
  @ApiProperty()
  seats: OrganizationSeatsDTO;
  @ApiProperty()
  strings: OrganizationStringsDTO;
}

export class OrganizationUsageResponse extends ServiceApiResponse<OrganizationUsageDTO> {
  @ApiProperty()
  data: OrganizationUsageDTO;
}

export class ListOrganizationsResponse extends ServiceApiResponse<OrganizationDTO[]> {
  @ApiProperty({ type: OrganizationDTO, isArray: true })
  data: OrganizationDTO[];
}

export class OrganizationMemberDTO {
  @ApiProperty()
  userId: string;
  @ApiProperty()
  name: string;
  @ApiProperty()
  email: string;
  @ApiProperty({ enum: OrganizationRole })
  role: OrganizationRole;
}

export class ListOrganizationMembersResponse extends ServiceApiResponse<OrganizationMemberDTO[]> {
  @ApiProperty({ type: OrganizationMemberDTO, isArray: true })
  data: OrganizationMemberDTO[];
}

export class OrganizationMemberResponse extends ServiceApiResponse<OrganizationMemberDTO> {
  @ApiProperty()
  data: OrganizationMemberDTO;
}

export class OrganizationInviteDTO {
  @ApiProperty()
  id: string;
  @ApiProperty()
  email: string;
  @ApiProperty({ enum: [OrganizationRole.Admin, OrganizationRole.Member] })
  role: OrganizationRole;
  @ApiProperty({ enum: InviteStatus })
  status: InviteStatus;
}

export class OrganizationInviteCreatedDTO extends OrganizationInviteDTO {
  @ApiProperty({ description: 'Sign-up link for the invitee, also sent by email. Share it only with the invited person.' })
  inviteUrl: string;
}

export class ListOrganizationInvitesResponse extends ServiceApiResponse<OrganizationInviteDTO[]> {
  @ApiProperty({ type: OrganizationInviteDTO, isArray: true })
  data: OrganizationInviteDTO[];
}

export class OrganizationInviteCreatedResponse extends ServiceApiResponse<OrganizationInviteCreatedDTO | OrganizationMemberDTO> {
  @ApiProperty({ description: 'The new member (an account with a verified email joins at once), or the invite with its link' })
  data: OrganizationInviteCreatedDTO | OrganizationMemberDTO;
}

export class AcceptedOrganizationInviteDTO {
  @ApiProperty()
  organizationId: string;
  @ApiProperty()
  slug: string;
  @ApiProperty({ enum: OrganizationRole })
  role: OrganizationRole;
}

export class AcceptOrganizationInviteResponse extends ServiceApiResponse<AcceptedOrganizationInviteDTO> {
  @ApiProperty()
  data: AcceptedOrganizationInviteDTO;
}

export class CreateOrganizationRequest {
  @ApiProperty({ minLength: 2, maxLength: 80 })
  @IsString()
  @Length(2, 80)
  @Validate(IsNotOnlyWhitespace)
  name: string;

  @ApiPropertyOptional({ description: 'Derived from the name when left out', minLength: 3, maxLength: 40 })
  @IsOptional()
  @IsString()
  @Length(3, 40)
  slug?: string;
}

export class UpdateOrganizationRequest {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80 })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  @Validate(IsNotOnlyWhitespace)
  name?: string;

  @ApiPropertyOptional({ minLength: 3, maxLength: 40 })
  @IsOptional()
  @IsString()
  @Length(3, 40)
  slug?: string;
}

export class UpdateOrganizationMemberRequest {
  @ApiProperty({ enum: [OrganizationRole.Admin, OrganizationRole.Member] })
  @IsIn([OrganizationRole.Admin, OrganizationRole.Member])
  role: OrganizationRole;
}

export class TransferOwnershipRequest {
  @ApiProperty({ description: 'The member who becomes the owner; the current owner becomes an admin' })
  @IsString()
  @Length(1, 64)
  userId: string;
}

export class InviteOrganizationMemberRequest {
  @ApiProperty()
  @IsEmail()
  email: string;

  @ApiProperty({ enum: [OrganizationRole.Admin, OrganizationRole.Member] })
  @IsIn([OrganizationRole.Admin, OrganizationRole.Member])
  role: OrganizationRole;
}

export class AcceptOrganizationInviteRequest {
  @ApiProperty({ description: 'Token from the invitation link' })
  @IsString()
  @Length(1, 255)
  inviteToken: string;
}
