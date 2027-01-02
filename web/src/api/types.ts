// Made by server/Movo.Types from the C# contracts. Don't edit it: change the record and run `npm run types`.

export interface AccountForm {
  name: string | null;
  email: string | null;
}

export interface AccountView {
  person: PersonView;
  hasPassword: boolean;
  mayLeave: boolean;
  devices: SignedInDevice[];
}

export interface Addresses {
  found: string[];
}

export type AfterDownload = 'auto' | 'link' | 'copy' | 'move';

export interface AgeRating {
  label: string;
  country: string;
}

export interface AnswerRequest {
  yes: boolean;
}

export interface ApartView {
  folders: string[];
  above: string | null;
  kept: boolean;
}

export interface AppDevice {
  kind: ScreenKind;
  name: string;
}

export type AppKind = 'qBittorrent' | 'sabnzbd';

export interface AppSignIn {
  address: string;
  user: string | null;
  password: string | null;
  key: string | null;
}

export interface AppTest {
  answers: boolean;
  wentOn: number;
}

export interface AppTrial {
  trial: Trial;
  version: string | null;
  theirs: string | null;
  ours: string | null;
  linked: boolean;
  guesses: string[];
}

export interface AppView {
  kind: AppKind;
  name: string;
  address: string;
  user: string | null;
  usesKey: boolean;
  answers: boolean;
  trouble: string | null;
  help: string | null;
  refused: boolean;
  version: string | null;
  folder: SameFolder | null;
  linked: boolean;
}

export interface AskAnswer {
  requestId: string;
  outcome: AskOutcome;
}

export interface AskDone {
  undo: string;
  files: number;
  late: number;
}

export interface AskEpisode {
  number: number;
  name: string;
  out: boolean;
  here: boolean;
  airs: string | null;
}

export interface AskFile {
  name: string;
  size: number;
}

export interface AskFolder {
  path: string;
  name: string;
  files: number;
}

export interface AskFor {
  titleId: string;
  seasons: number[] | null;
  episodes: EpisodeRef[] | null;
  qualityId: string | null;
}

export interface AskLeave {
  path: string;
}

export type AskOutcome = 'asked' | 'started' | 'joined' | 'added' | 'already';

export interface AskPerson {
  kind: QuestionKind;
}

export interface AskSeason {
  number: number;
  episodes: number;
  out: number;
  here: number;
  asked: boolean;
  airs: string | null;
  missing: number[];
}

export interface AskView {
  id: string;
  sets: string[];
  kind: TitleKind;
  read: string;
  year: number | null;
  season: number | null;
  file: string;
  files: number;
  size: number;
  resolution: number | null;
  guesses: TitleCard[];
  lead: string | null;
  same: string | null;
  why: string;
  minutes: number | null;
  runs: number | null;
  together: string | null;
  folder: string;
  near: string[];
  nearMore: number;
  inside: AskFile[];
  leave: AskFolder | null;
  was: string | null;
  ours: boolean;
}

export type AskWhen = 'first' | 'normal' | 'last';

export interface AskedSite {
  id: string;
  name: string;
  results: number;
  milliseconds: number;
  problem: string | null;
}

export interface AskingForm {
  skipsApproval: boolean;
  limit: Limit | null;
}

export interface AsksLeft {
  count: number | null;
  limit: Limit | null;
  freesAt: string | null;
}

export interface AsksView {
  questions: number;
  files: number;
  items: AskView[];
}

export type BackupEvery = 'night' | 'week' | 'never';

export interface BackupView {
  id: string;
  madeAt: string;
  size: number;
  version: string;
  people: number;
  titles: number;
  here: boolean;
  tooNew: boolean;
}

export interface BackupsView {
  folder: string;
  every: BackupEvery;
  trouble: string | null;
  elsewhere: boolean;
  version: string;
  backups: BackupView[];
  update: UpdateView;
}

export interface BetterCopies {
  haveName: string | null;
  haveResolution: number | null;
  haveSize: number;
  haveLanguages: string[];
  offers: OfferView[];
  looking: boolean;
  found: number;
  speed: number | null;
  language: string | null;
  stays: boolean;
  old: OldFile | null;
}

export interface CarryOn {
  titleId: string;
  name: string;
  kind: TitleKind;
  season: number | null;
  episode: number | null;
  episodeName: string | null;
  at: number;
  length: number | null;
  watchedAt: string;
  hasStill: boolean;
}

export interface CatalogueKey {
  key: string;
  region: string | null;
}

export interface CatalogueRegion {
  region: string;
}

export type CatalogueState = 'missing' | 'fine' | 'refused' | 'away';

export interface CatalogueView {
  state: CatalogueState;
  key: string | null;
  fixed: boolean;
  region: string;
  says: string | null;
}

export interface CheckAnswer {
  always: boolean;
  change: CheckChange | null;
}

export interface CheckChange {
  titleId: string | null;
  tags: string[] | null;
  folderId: string | null;
  film: string | null;
}

export interface CheckCount {
  waiting: number;
}

export interface CheckFile {
  path: string;
  name: string;
  size: number;
  kind: string;
  title: string | null;
  goes: string | null;
  chosen: boolean;
}

export interface CheckView {
  id: string;
  requestId: string | null;
  code: string;
  why: string;
  sure: boolean;
  canFile: boolean;
  title: TitleRef;
  asked: TitleRef;
  what: string;
  by: PersonRef[];
  release: string;
  app: string | null;
  clues: ClueView[];
  goes: string | null;
  howTitle: string | null;
  howText: string | null;
  tags: TagView[];
  folderId: string | null;
  byTags: string | null;
  folders: PlaceChoice[];
  rules: PlaceChoice[];
  ruleId: string | null;
  files: CheckFile[];
  byHand: boolean;
  stays: string | null;
}

export type CheckWhen = 'unsure' | 'always' | 'never';

export interface Choice {
  id: string;
  name: string;
}

export interface ClueView {
  ok: boolean;
  text: string;
}

export interface CollectionPart {
  name: string;
  part: number | null;
  of: number | null;
}

export interface CollectionView {
  name: string;
  titles: TitleCard[];
}

export type Computer = 'docker' | 'windows' | 'mac' | 'linux';

export interface ConnectNtfy {
  address: string;
  key: string | null;
}

export interface CopyView {
  coming: boolean;
  resolution: number | null;
  hdr: boolean;
  dolbyVision: boolean;
  source: string | null;
  sound: string[];
  subtitles: string[];
  size: number;
  allResolution?: number | null;
  allHdr?: boolean | null;
  allDolbyVision?: boolean | null;
  atmos?: boolean | null;
  channels?: number | null;
  sdh?: boolean | null;
  audioDescription?: boolean | null;
  hasSubtitles?: boolean | null;
}

export interface CopyingView {
  percent: number;
  minutesLeft: number | null;
}

export interface Credit {
  id: number;
  name: string;
  as: string | null;
  hasPicture?: boolean;
}

export interface DeclineRequest {
  reason: string | null;
}

export interface DiscoverFilters {
  genres: string[];
  languages: Choice[];
  services: Choice[];
  region: string;
}

export interface DiscoverRow {
  key: string;
  name: string;
  titles: TitleCard[];
  more?: boolean;
}

export interface DiscoverView {
  lead: TitleCard[];
  rows: DiscoverRow[];
  oldSince: string | null;
  popular: TitleCard[];
}

export type DiskState = 'fine' | 'unknown' | 'gone' | 'silent';

export interface DoorView {
  jellyfin: boolean;
  email: boolean;
  on: Computer | null;
}

export type DownloadState = 'starting' | 'downloading' | 'filing' | 'checking';

export interface DownloadView {
  id: string;
  requestId: string | null;
  title: TitleRef;
  what: string;
  release: string;
  facts: ReleaseFacts;
  app: string | null;
  state: DownloadState;
  percent: number;
  size: number;
  speed: number;
  secondsLeft: number | null;
  paused: boolean;
  detail: string;
  stuck: Stuck | null;
  way: string[];
  at: number;
  tags: string[];
  checkId: string | null;
  copy?: CopyingView | null;
}

export interface DownloadsView {
  now: DownloadView[];
  filed: FiledView[];
  silent: AppView[];
}

export interface EmailDraft {
  done: EmailStep[];
  domain: string | null;
  key: string | null;
  from: string | null;
}

export type EmailState = 'off' | 'works' | 'full' | 'refused';

export type EmailStep = 'account' | 'domain' | 'records' | 'key' | 'from';

export interface EmailView {
  state: EmailState;
  from: string | null;
  domain: string | null;
  key: string | null;
  sentToday: number;
  dayLimit: number | null;
  kept: number;
  waiting: number;
  failed: number;
  trouble: string | null;
  again: string | null;
  draft: EmailDraft | null;
  missed: PersonRef[];
}

export type EpisodeMark = 'here' | 'onTheWay' | 'soon' | 'missing' | 'none';

export interface EpisodeRef {
  season: number;
  number: number;
}

export interface EpisodeView {
  season: number;
  number: number;
  name: string;
  airs: string | null;
  minutes: number | null;
  picture: boolean;
  mark: EpisodeMark;
  overview?: string | null;
}

export interface Everybody {
  cast: Credit[];
  crew: Credit[];
}

export interface ExampleTitle {
  id: string;
  name: string;
}

export interface Fault {
  code: string;
  title: string;
  text: string;
}

export interface FieldChoice {
  id: string;
  label: string;
}

export type FieldKind = 'text' | 'secret' | 'switch' | 'choice' | 'note';

export interface FileAnswer {
  sets: string[];
  titleId: string | null;
  was: string | null;
}

export interface FileAnswers {
  answers: FileAnswer[];
}

export interface FiledView {
  id: string;
  title: TitleRef;
  path: string;
  tags: string[];
  size: number;
  at: string;
}

export type FindState = 'missing' | 'looking' | 'none' | 'waits';

export interface FitsView {
  count: number;
  first: TitleRef[];
  shared: number;
}

export interface FixChange {
  titleId: string | null;
  tags: string[] | null;
  folderId: string | null;
}

export type FixKind = 'address' | 'cookie' | 'unlock' | 'anyWay' | 'account';

export interface FixView {
  id: string;
  title: TitleRef;
  size: number;
  path: string;
  tags: TagView[];
  folderId: string | null;
  byTags: string | null;
  folders: PlaceChoice[];
  goes: string;
  moves: boolean;
  oneDisk: boolean;
  changed: boolean;
  says: string;
  busy: boolean;
}

export interface FolderChoice {
  id: string;
  path: string;
}

export interface FolderList {
  path: string;
  name: string;
  parent: string | null;
  folders: FolderPlace[];
  canRead: boolean;
  canWrite: boolean;
  free: number | null;
  total: number | null;
  usedFor: string | null;
  problem: string | null;
  inContainer: boolean;
  things: number | null;
}

export interface FolderPlace {
  name: string;
  path: string;
  says: string | null;
  free: number | null;
  isDisk: boolean;
  things: number | null;
}

export type FolderState = 'waiting' | 'reading' | 'fine' | 'gone' | 'emptied' | 'noRead' | 'noWrite';

export interface FolderTry {
  signIn: AppSignIn;
  theirs: string;
  ours: string;
}

export interface FollowChange {
  get: boolean | null;
  tell: boolean | null;
}

export interface FollowView {
  titleId: string;
  running: boolean;
  get: boolean;
  tell: boolean;
  mayGet: boolean;
  next: EpisodeRef | null;
  nextName: string | null;
  nextAirs: string | null;
}

export interface Forecast {
  offer: OfferView | null;
  downloads: number;
  size: number;
  minutes: number | null;
  found: number;
  episodes: number;
  short: number;
}

export interface ForgotForm {
  name: string;
}

export interface HappenedView {
  id: string;
  at: string;
  title: string;
  text: string;
  problem: boolean;
}

export interface HealthAct {
  label: string;
  open: string | null;
  post: string | null;
}

export type HealthGroup = 'files' | 'finding' | 'programs' | 'safety';

export type HealthLevel = 'fine' | 'attention' | 'broken';

export interface HealthLine {
  id: string;
  level: HealthLevel;
  title: string;
  text: string;
  path: string | null;
  group: HealthGroup;
  icon: string | null;
  act: HealthAct | null;
  off: boolean;
}

export interface HealthPart {
  group: HealthGroup;
  lines: HealthLine[];
}

export interface HealthView {
  groups: HealthPart[];
  at: string;
}

export interface HelloView {
  id: string;
}

export interface ImdbView {
  on: boolean;
  state: ScoresState;
  titles: number;
  bytes: number;
  madeAt: string | null;
  lookedAt: string | null;
  says: string | null;
}

export interface IndexerChange {
  name: string | null;
  on: boolean | null;
  movies: boolean | null;
  series: boolean | null;
  when: AskWhen | null;
  leastSeeds: number | null;
  share: ShareHow | null;
  own: ShareRule | null;
  cap: number | null;
  noCap: boolean | null;
  skippedCategories: number[] | null;
  everyMinutes: number | null;
  skip: number | null;
  use: number | null;
}

export interface IndexerDay {
  day: string;
  asked: number;
  found: number;
  taken: number;
}

export interface IndexerDraft {
  site: string | null;
  name: string | null;
  address: string | null;
  file: string | null;
  key: string | null;
  user: string | null;
  password: string | null;
  code: string | null;
  cookie: string | null;
  anyWay: boolean;
  agent: string | null;
  helper: string | null;
  unlock: boolean;
  fields: Record<string, string> | null;
}

export interface IndexerPage {
  indexer: IndexerView;
  days: IndexerDay[];
  copy: PageCopyView | null;
}

export interface IndexerTrouble {
  kind: TroubleKind;
  title: string;
  text: string;
  note: string;
  act: string | null;
  until: string | null;
  movedTo: string | null;
  repair: boolean;
}

export interface IndexerView {
  id: string;
  name: string;
  site: SiteView;
  address: string;
  on: boolean;
  trouble: IndexerTrouble | null;
  milliseconds: number | null;
  askedToday: number;
  cap: number | null;
  siteCap: number | null;
  movies: boolean;
  series: boolean;
  when: AskWhen;
  leastSeeds: number;
  share: ShareHow;
  goal: ShareRule;
  skippedCategories: number[];
  everyMinutes: number;
  signedInAs: string | null;
  byCookie: boolean;
  secretAt: string | null;
  addedAt: string;
  otherAddresses: string[];
  slow: boolean;
  helper: string | null;
  proxy: ProxyView | null;
  fields: Record<string, string> | null;
}

export interface InviteForm {
  role: Role;
  limit: Limit | null;
  skipsApproval: boolean;
  times: number;
  endsAt: string;
}

export interface InviteLetterForm {
  email: string;
}

export interface InviteLink {
  invite: InviteView;
  secret: string;
  link: string;
  reach: Reach;
}

export interface InviteOffer {
  state: InviteState;
  by: string | null;
  role: Role;
  limit: Limit | null;
  skipsApproval: boolean;
  email: string | null;
  byPicture: string | null;
}

export type InviteState = 'open' | 'used' | 'ended' | 'gone';

export interface InviteView {
  id: string;
  code: string;
  role: Role;
  limit: Limit | null;
  skipsApproval: boolean;
  times: number;
  used: number;
  madeAt: string;
  endsAt: string;
  by: PersonRef | null;
  sentTo: string | null;
  may: boolean;
}

export interface JoinForm {
  secret: string;
  jellyfin: boolean;
  name: string;
  password: string;
  email: string | null;
  device: AppDevice | null;
  picture: string | null;
}

export interface JoinedView {
  person: PersonView;
  new: boolean;
  token: string | null;
  key?: ServerKey | null;
}

export interface KeptFile {
  path: string;
  why: string;
}

export interface KnownTitle {
  title: TitleCard;
  votes: number;
  names: string[];
}

export interface LanguageEffect {
  language: string | null;
  forecast: Forecast;
}

export interface LeftOutView {
  id: string;
  path: string;
  files: number;
}

export interface LeftView {
  folders: LeftOutView[];
  files: LeftOutView[];
  moreFiles: number;
}

export interface LetterSample {
  id: string;
  name: string;
  subject: string;
  html: string;
  text: string;
}

export type LetteringInk = 'white' | 'colours';

export interface LibraryFolderForm {
  path: string;
  kind: TitleKind;
  tag: string | null;
  qualityId: string | null;
}

export interface LibraryFolderView {
  id: string;
  path: string;
  kind: TitleKind;
  tag: string | null;
  titles: number;
  free: number | null;
  total: number | null;
  state: FolderState;
  says: string | null;
  vanished: number;
  readAt: string | null;
  qualityId: string | null;
  mayHaveQuality: boolean;
}

export interface LibraryTitle {
  title: TitleCard;
  resolution: number | null;
  size: number;
  addedAt: string;
  episodesMissing: number;
  goneAt: string | null;
  seasons: number[];
  lacks: SubtitleLack | null;
}

export interface LibraryView {
  titles: LibraryTitle[];
  total: number;
  size: number;
  genres: string[];
  newest: string | null;
  instead: string | null;
  lacking: number;
}

export interface Limit {
  count: number;
  per: LimitPer;
}

export type LimitPer = 'week' | 'month';

export interface LinkAnswer {
  doubt: OfferView | null;
}

export interface ListRefreshed {
  mended: string[];
}

export interface LockedFolder {
  path: string;
  titles: number;
  inContainer: boolean;
  runsAs: string;
}

export interface LogView {
  text: string;
}

export interface LooseFileView {
  path: string;
  name: string;
  size: number;
  fits: boolean;
}

export interface MakerTitles {
  id: number;
  name: string;
  titles: TitleCard[];
  hasPicture?: boolean;
  does?: string | null;
  parts?: Record<string, string>;
  biography?: string | null;
}

export interface MakerView {
  id: number;
  name: string;
  knownFor: string;
  titles: number | null;
}

export interface Me {
  person: PersonView | null;
  setupDone: boolean;
  serverName: string;
  version: string;
  key?: ServerKey | null;
  sharpStills?: boolean;
}

export interface MovoAddress {
  address: string;
  reach: Reach;
}

export interface MyNews {
  email: string | null;
  emailWorks: boolean;
  phones: string | null;
  ntfy: string | null;
  phoneOn: boolean;
  own: boolean;
  topic: string | null;
  choices: NewsChoice[];
  owner: string;
}

export interface MySubtitles {
  languages: string[];
  sounds: boolean;
  same: boolean;
  home: SubtitleLanguage[];
  all: SubtitleLanguage[];
}

export interface NameForm {
  secret: string;
  name: string;
  email: string | null;
}

export interface NameIsFree {
  name: boolean;
  email: boolean;
}

export interface NewFolder {
  in: string;
  name: string;
}

export interface NewPasswordDone {
  person: PersonView;
  signedOut: number;
}

export interface NewPasswordForm {
  secret: string;
  password: string;
}

export interface NewsChange {
  topic: NewsTopic;
  movo: boolean | null;
  phone: boolean | null;
  email: boolean | null;
}

export interface NewsChoice {
  topic: NewsTopic;
  movo: boolean;
  phone: boolean;
  email: boolean;
  always: boolean;
}

export type NewsKind = 'asked' | 'approved' | 'declined' | 'ready' | 'stuck' | 'check' | 'question' | 'answer' | 'problem' | 'joined' | 'system' | 'signIn';

export type NewsTopic = 'asked' | 'stuck' | 'joined' | 'approved' | 'ready' | 'signIn' | 'password';

export interface NoteRequest {
  text: string;
}

export interface NoteView {
  id: string;
  kind: NewsKind;
  text: string;
  at: string;
  read: boolean;
  titleId: string | null;
  link: string | null;
}

export interface NotesView {
  notes: NoteView[];
  unread: number;
}

export interface NtfyDraft {
  done: NtfyStep[];
  address: string | null;
  key: string | null;
  topic: string | null;
}

export type NtfyStep = 'run' | 'connect' | 'app' | 'topic' | 'test';

export interface NtfyView {
  phones: PhonesView;
  on: boolean;
  address: string | null;
  key: string | null;
  showTitles: boolean;
  users: string[];
  trouble: string | null;
  draft: NtfyDraft | null;
}

export interface OfferView {
  id: string;
  name: string;
  indexerId: string;
  indexerName: string;
  protocol: Protocol;
  size: number;
  seeds: number | null;
  publishedAt: string | null;
  facts: ReleaseFacts;
  fits: boolean;
  score: number;
  why: string[];
  whyNot: string[];
}

export interface OldChoice {
  delete: OldFile | null;
}

export interface OldFile {
  path: string;
  size: number;
  changedAt: string;
}

export interface OmdbKey {
  key: string;
}

export interface OmdbView {
  on: boolean;
  state: ScoresState;
  key: string | null;
  fixed: boolean;
  asked: number;
  most: number;
  says: string | null;
}

export interface OpenOutside {
  way: OutsideWay;
  address: string;
  anyway: boolean;
}

export type OutsideWay = 'tailscale' | 'domain';

export interface OverviewView {
  waiting: RequestGroup;
  moving: RequestGroup;
  newest: string | null;
}

export interface OwnerForm {
  name: string;
  password: string;
  email: string | null;
  serverName: string;
  code: string | null;
}

export interface PageCopyView {
  path: string;
  results: number;
  removed: number;
  at: string;
}

export interface PairAsk {
  name: string;
  kind: ScreenKind;
}

export interface PairForm {
  kind: ScreenKind;
  name: string;
}

export interface PairStart {
  ticket: string;
  code: string;
  until: string;
}

export type PairState = 'waiting' | 'yes' | 'late';

export interface PairView {
  state: PairState;
  token: string | null;
}

export interface PasswordCodeForm {
  name: string | null;
  code: string;
}

export interface PasswordForm {
  current: string;
  password: string;
}

export interface PasswordLetterForm {
  secret: string;
  code: string;
}

export interface PasswordLink {
  link: string;
  code: string;
  reach: Reach;
  endsAt: string;
  email: string | null;
}

export interface PasswordLinkOffer {
  state: PasswordLinkState;
  name: string | null;
}

export type PasswordLinkState = 'open' | 'used' | 'ended' | 'gone';

export interface PasswordTicket {
  secret: string;
}

export interface PersonMay {
  roles: Role[];
  change: boolean;
  handOver: boolean;
}

export interface PersonPage {
  person: PersonView;
  joinedAt: string;
  devices: SignedInDevice[];
  may: PersonMay;
}

export interface PersonRef {
  id: string;
  name: string;
  picture: string | null;
}

export interface PersonView {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  skipsApproval: boolean;
  limit: Limit | null;
  via: string;
  seenAt: string | null;
  picture: string | null;
}

export interface PhonesView {
  on: boolean;
  address: string;
  done: NtfyStep[];
  topic: string | null;
  trouble: string | null;
}

export interface PictureForm {
  picture: string | null;
}

export interface PictureHolder {
  id: string;
  name: string;
}

export interface PlaceChoice {
  id: string;
  kind: TitleKind;
  path: string;
  tag: string | null;
  says: string | null;
}

export interface PlaceTry {
  what: string;
  path: string;
  theirs: string | null;
}

export interface PlaceView {
  path: string | null;
  there: boolean;
  free: number | null;
  total: number | null;
  disk: string | null;
  diskKind: string | null;
  fault: Fault | null;
}

export interface PlacesChange {
  temp: boolean | null;
  skipFull: boolean | null;
  after: AfterDownload | null;
  apart?: boolean | null;
}

export interface PlacesView {
  unfinished: PlaceView;
  finished: PlaceView;
  movies: PlaceView;
  series: PlaceView;
  temp: boolean;
  skipFull: boolean;
  after: AfterDownload;
  linked: boolean;
  oneDisk: boolean;
  byTag: number;
  torrentApp: string | null;
  tempWorks: boolean;
  suggested: string | null;
  usenet: PlaceView | null;
  usenetSuggested: string | null;
  usenetSoon: string | null;
  docker: boolean;
  apart?: ApartView | null;
}

export interface PlayAsk {
  titleId: string;
  screen: PlayScreen;
  season: number | null;
  episode: number | null;
  fileId: string | null;
  from: number | null;
  sound: string | null;
  most: number | null;
}

export interface PlayBusy {
  watching: number;
  converting: number;
}

export interface PlayChange {
  sound: string | null;
  most: number | null;
  from: number | null;
  burn: string | null;
  subtitle: string | null;
  even?: PlayEven | null;
}

export interface PlayChapter {
  at: number;
  name: string;
}

export interface PlayCopy {
  id: string;
  size: number;
  facts: string[];
}

export interface PlayEpisode {
  season: number;
  episode: number;
  here: boolean;
  at: number | null;
  length: number | null;
  watched: boolean;
}

export type PlayEven = 'off' | 'little' | 'lot';

export interface PlayFind {
  language: SubtitleLanguage;
  reads: boolean;
  state: FindState;
  why: string | null;
}

export type PlayHow = 'asIs' | 'repack' | 'convert';

export interface PlayLate {
  at: number;
  length: number;
  when: string;
  season: number | null;
  episode: number | null;
}

export interface PlayNext {
  season: number;
  episode: number;
  name: string | null;
  length: number | null;
  hasStill: boolean;
}

export interface PlayPlace {
  at: number;
  playing: boolean;
}

export interface PlayScreen {
  kind: ScreenKind;
  containers: string[];
  video: ScreenVideo[];
  hdr: string[];
  sound: ScreenSound[];
  most: number | null;
  calms?: boolean;
  evens?: boolean;
}

export interface PlaySettings {
  atOnce: number;
}

export interface PlaySound {
  id: string;
  language: string | null;
  name: string;
  codec: string;
  channels: number;
  on: boolean;
}

export interface PlaySpan {
  from: number;
  to: number;
}

export interface PlayStart {
  id: string;
  how: PlayHow;
  why: string[];
  url: string;
  hls: boolean;
  from: number;
  length: number;
  titleId: string;
  name: string;
  season: number | null;
  episode: number | null;
  episodeName: string | null;
  facts: string[];
  sounds: PlaySound[];
  subtitles: PlaySubtitle[];
  chapters: PlayChapter[];
  next: PlayNext | null;
  subtitle: string | null;
  rate: number;
  intro: PlaySpan | null;
  credits: number | null;
  waits: EpisodeRef | null;
  strip: PlayStrip | null;
  oneSound?: boolean;
  even?: PlayEven | null;
  finds: PlayFind[] | null;
}

export interface PlayStrip {
  url: string;
  every: number;
  wide: number;
  high: number;
  across: number;
  down: number;
  count: number;
}

export interface PlaySubtitle {
  id: string;
  language: string | null;
  name: string;
  forced: boolean;
  sounds: boolean;
  picture: boolean;
  url: string | null;
  fresh: boolean;
}

export interface PlayTitle {
  titleId: string;
  at: number | null;
  length: number | null;
  watched: boolean;
  facts: string[];
  sound: string[];
  subtitles: string[];
  next: PlayNext | null;
  episodes: PlayEpisode[];
  waits: EpisodeRef | null;
  files: PlayCopy[];
  tracks?: PlayTracks | null;
}

export interface PlayTracks {
  sounds: TrackSound[];
  subtitles: TrackWords[];
}

export interface PlayView {
  connected: boolean;
  link: string | null;
  answers: boolean;
}

export interface PlayerChange {
  libraries: string[] | null;
  opensAt: string | null;
}

export interface PlayerLibrary {
  id: string;
  name: string;
  kind: string;
  folders: string[];
  on: boolean;
}

export interface PlayerSave {
  ticket: string;
  libraries: string[];
}

export interface PlayerSignIn {
  address: string;
  user: string | null;
  password: string | null;
  key: string | null;
}

export interface PlayerTrial {
  trial: Trial;
  ticket: string | null;
  libraries: PlayerLibrary[];
}

export interface PlayerView {
  connected: boolean;
  answers: boolean;
  trouble: string | null;
  name: string | null;
  address: string | null;
  opensAt: string | null;
  version: string | null;
  libraries: PlayerLibrary[];
}

export interface PosterLight {
  h1: number;
  c1: number;
  h2: number;
  c2: number;
}

export interface PosterView {
  id: string;
  name: string;
  hasPoster: boolean;
}

export interface ProblemView {
  code: string;
  message: string;
  field: string | null;
}

export type Protocol = 'torrent' | 'usenet';

export interface ProxyDraft {
  kind: ProxyKind | null;
  address: string | null;
  user: string | null;
  password: string | null;
}

export type ProxyKind = 'http' | 'socks5';

export interface ProxyView {
  kind: ProxyKind;
  address: string;
  user: string | null;
}

export interface PutSubtitleFile {
  season: number | null;
  episode: number | null;
}

export interface QualityChange {
  movies: string | null;
  series: string | null;
  languages: string[] | null;
  original: boolean | null;
  accept: string | null;
  drop: string | null;
}

export interface QualityChoice {
  id: string;
  name: string;
  text: string;
}

export interface QualityChoices {
  all: QualityChoice[];
  default: string;
  languages: string[];
  folder: string | null;
}

export interface QualityDraft {
  name: string;
  resolutions: number[];
  wantsHdr: boolean;
  movieBest: number;
  movieMost: number;
  episodeBest: number;
  episodeMost: number;
}

export interface QualityEffect {
  qualityId: string;
  forecast: Forecast;
}

export interface QualityExample {
  titleName: string;
  offers: OfferView[];
  titleId: string;
  titles: ExampleTitle[] | null;
}

export interface QualitySettings {
  all: QualityView[];
  movies: string;
  series: string;
  languages: string[];
  original: boolean;
  knownLanguages: string[];
  chosen: boolean;
}

export interface QualityView {
  id: string;
  name: string;
  movieText: string;
  episodeText: string;
  ready: boolean;
  resolutions: number[];
  wantsHdr: boolean;
  movieBest: number;
  movieMost: number;
  episodeBest: number;
  episodeMost: number;
}

export interface QuestionChoice {
  kind: QuestionKind;
  text: string;
  yes: string;
}

export type QuestionKind = 'firstSeason' | 'smallerFile' | 'english' | 'stillWanted';

export interface QuickCode {
  ticket: string;
  code: string;
}

export interface QuietSite {
  name: string;
  why: string;
}

export type Reach = 'anywhere' | 'home' | 'here' | 'unknown';

export interface ReadNotes {
  ids: string[] | null;
}

export type ReasonTone = 'good' | 'know' | 'bad';

export interface ReleaseFacts {
  title: string | null;
  year: number | null;
  resolution: number | null;
  source: string | null;
  codec: string | null;
  hdr: boolean;
  dolbyVision: boolean;
  audio: string | null;
  languages: string[];
  seasons: number[];
  episodes: number[];
  group: string | null;
  proper: boolean;
  aired: string | null;
  subtitles: string[];
}

export interface Removal {
  free: number;
  kept: KeptFile[];
}

export interface RemoveDownload {
  lookAgain: boolean;
}

export interface ReportWrong {
  titleId: string;
  kind: WrongKind;
}

export interface RequestChange {
  seasons: number[] | null;
  episodes: EpisodeRef[] | null;
  qualityId: string | null;
  languages: string[] | null;
  start: StartWhen | null;
  startAt: string | null;
  folderId: string | null;
  picks: SeasonPick[] | null;
}

export interface RequestCounts {
  waiting: number;
}

export interface RequestFix {
  qualityId: string | null;
  anyLanguage: boolean;
  forecast: Forecast;
}

export interface RequestGroup {
  lines: RequestLine[];
  count: number;
}

export interface RequestLine {
  id: string;
  titleId: string;
  kind: TitleKind;
  titleName: string;
  year: number | null;
  by: PersonRef[];
  askedAt: string;
  state: RequestState;
  percent: number;
  minutesLeft: number | null;
  stuck: Stuck | null;
  holdUntil: string | null;
  paused: boolean;
  seasons: number[];
  episodes: EpisodeRef[];
  declinedBecause: string | null;
  followed: boolean;
  more: RequestMore | null;
  copy?: CopyingView | null;
}

export interface RequestLists {
  waiting: RequestGroup;
  moving: RequestGroup;
  ready: RequestGroup;
  declined: RequestGroup;
  left: AsksLeft;
  boss: string;
  newest: string | null;
}

export interface RequestLook {
  looking: boolean;
  at: string | null;
  found: number;
  asked: number;
  answered: number;
  again: string | null;
  noIndexer: boolean;
}

export interface RequestMore {
  by: PersonRef[];
  seasons: number[];
  episodes: EpisodeRef[];
  at: string;
}

export interface RequestNeeds {
  wrong: WrongView[];
  stuck: RequestLine[];
}

export interface RequestPage {
  request: RequestView;
  mine: boolean;
  mayChange: boolean;
  mayCancel: boolean;
  mayUndo: boolean;
  followed: boolean;
  swap: boolean;
  boss: string;
  note: string | null;
  askerLeft: AsksLeft | null;
  more: RequestMore | null;
  wish: RequestWish;
  was: RequestWish | null;
  seasons: AskSeason[];
  choices: QualityChoices;
  folders: FolderChoice[];
  look: RequestLook;
  gets: Forecast | null;
  asAsked: Forecast | null;
  qualities: QualityEffect[];
  languages: LanguageEffect[];
  fixes: RequestFix[];
  offers: OfferView[];
  parts: RequestPart[];
  talk: RequestTalk[];
  questions: QuestionChoice[];
  speed: number | null;
  goes: string | null;
  free: number | null;
  comes: string | null;
  fileProblem: string | null;
  qualityGone: boolean;
  old: OldFile | null;
  stays: boolean;
  both: string | null;
}

export interface RequestPart {
  id: string;
  seasons: number[];
  episodes: EpisodeRef[];
  state: RequestState;
  percent: number;
  stuck: Stuck | null;
  checkId: string | null;
  size: number;
  release: OfferView | null;
}

export interface RequestProgress {
  id: string;
  titleId: string;
  percent: number;
  minutesLeft: number | null;
  parts: Record<string, number>;
  copy?: CopyingView | null;
}

export type RequestState = 'asked' | 'approved' | 'searching' | 'nothing' | 'found' | 'downloading' | 'importing' | 'ready' | 'declined';

export interface RequestStep {
  at: string;
  text: string;
}

export interface RequestTalk {
  id: string;
  from: PersonRef;
  to: PersonRef;
  text: string;
  yes: string;
  answer: boolean | null;
  at: string;
}

export interface RequestView {
  id: string;
  titleId: string;
  kind: TitleKind;
  titleName: string;
  year: number | null;
  by: PersonRef[];
  askedAt: string;
  state: RequestState;
  percent: number;
  minutesLeft: number | null;
  stuck: Stuck | null;
  holdUntil: string | null;
  paused: boolean;
  seasons: number[];
  episodes: EpisodeRef[];
  qualityId: string | null;
  languages: string[];
  release: OfferView | null;
  declinedBecause: string | null;
  steps: RequestStep[];
  copy?: CopyingView | null;
}

export interface RequestWish {
  seasons: number[];
  episodes: EpisodeRef[];
  qualityId: string | null;
  languages: string[];
  start: StartWhen;
  startAt: string | null;
  folderId: string | null;
}

export interface RestoreBackup {
  password: string | null;
}

export interface RestoredView {
  madeAt: string;
  people: number;
  movies: number;
  series: number;
  indexers: number;
  lost: string[];
  restarts: boolean;
}

export type Role = 'owner' | 'admin' | 'member' | 'viewer';

export interface RoleForm {
  role: Role;
}

export interface RoomDone {
  freed: number;
  gone: string[];
  kept: RoomKept[];
}

export interface RoomKept {
  title: string;
  why: string;
}

export interface RoomPick {
  titleId: string;
  seen: string;
}

export interface RoomPress {
  titles: RoomPick[];
}

export interface RoomTitle {
  title: TitleRef;
  size: number;
  quality: string;
  addedAt: string | null;
  frees: number;
  why: string | null;
  seen: string;
}

export interface RoomView {
  free: number | null;
  titles: RoomTitle[];
  total: number;
  size: number;
  path: string | null;
}

export interface RuleView {
  folderId: string;
  kind: TitleKind;
  tag: string;
  says: string;
  path: string;
  fits: number;
  elsewhere: number;
  shared: number;
}

export interface SameFolder {
  theirs: string;
  ours: string;
}

export interface SaveBackupEvery {
  every: BackupEvery;
}

export interface SaveEmailDraft {
  did: EmailStep | null;
  domain: string | null;
  key: string | null;
  from: string | null;
  again: EmailStep[] | null;
}

export interface SaveHome {
  address: string;
  anyway: boolean;
}

export interface SaveMyNews {
  phoneOn: boolean | null;
  choices: NewsChange[] | null;
  own: boolean | null;
}

export interface SaveMySubtitles {
  languages: string[];
  sounds: boolean;
}

export interface SaveNtfyDraft {
  did: NtfyStep | null;
  key: string | null;
  again: NtfyStep | null;
}

export interface SavePhones {
  on: boolean | null;
  did: NtfyStep | null;
  again: NtfyStep | null;
}

export interface SaveSubtitleSettings {
  home: string[] | null;
  skip: boolean | null;
  foreign: boolean | null;
  sounds: boolean | null;
  old: boolean | null;
}

export interface SaveTiming {
  move: number;
  stretch: number;
  season: number | null;
  episode: number | null;
}

export interface SayWrong {
  what: SubtitleWrong;
  season: number | null;
  episode: number | null;
}

export interface ScanView {
  running: boolean;
  reading: string | null;
  movies: number;
  series: number;
  size: number;
  waiting: number;
  unsure: number;
  wall: PosterView[];
  problem: string | null;
}

export interface Score {
  from: ScoreFrom;
  value: number;
  outOf: number;
  votes: number | null;
  url: string | null;
  oldSince: string | null;
}

export type ScoreFrom = 'imdb' | 'rottenTomatoes' | 'metacritic' | 'tmdb';

export type ScoresState = 'off' | 'waiting' | 'fine' | 'missing' | 'untested' | 'refused' | 'usedUp' | 'away';

export interface ScoresSwitch {
  imdb: boolean | null;
  omdb: boolean | null;
}

export interface ScoresView {
  imdb: ImdbView;
  omdb: OmdbView;
}

export type ScreenKind = 'browser' | 'iphone' | 'ipad' | 'android' | 'appleTv' | 'androidTv';

export interface ScreenSound {
  codec: string;
  channels: number;
}

export interface ScreenVideo {
  codec: string;
  bits: number;
  height: number;
}

export interface SearchView {
  titles: TitleCard[];
  people: MakerView[];
  page: number;
  pages: number;
  oldSince: string | null;
  with: TitleWith[];
  exactly: string | null;
  instead: string | null;
  meant: string | null;
  called: string | null;
  near: TitleCard[];
  season: number | null;
  total: number | null;
  here: number;
}

export interface SeasonPick {
  season: number;
  episodes: number[] | null;
}

export interface SeasonView {
  number: number;
  episodes: number;
  airs: string | null;
  marks: EpisodeMark[];
}

export interface SecretForm {
  secret: string;
}

export interface SendTest {
  to: string;
}

export type SentState = 'waiting' | 'sent' | 'failed';

export interface SentView {
  id: string;
  subject: string;
  to: string;
  at: string;
  state: SentState;
  why: string | null;
}

export interface ServerKey {
  n: string;
  e: string;
}

export interface ServerNameForm {
  name: string;
}

export interface ServerView {
  name: string;
  version: string;
  runs: string;
  home: string;
  onlyHere: boolean;
  outside: string | null;
  way: OutsideWay | null;
  canRestart: boolean;
  update: UpdateView;
}

export interface Settled {
  here: number;
  coming: number;
  undo: string[];
  stayed: string | null;
  folder: string | null;
}

export interface SetupCodeForm {
  code: string;
}

export interface SetupPlace {
  at: string;
  far: string;
  skipped: string[];
}

export interface SetupView {
  hasOwner: boolean;
  needsCode: boolean;
  at: string | null;
  far: string | null;
  skipped: string[];
  on: Computer | null;
}

export type ShareHow = 'site' | 'longer' | 'own';

export interface ShareRule {
  ratio: number | null;
  days: number | null;
}

export interface ShowTitles {
  on: boolean;
}

export interface SignInForm {
  name: string;
  password: string;
  device: AppDevice | null;
}

export interface SignedInDevice {
  id: string;
  name: string;
  startedAt: string;
  seenAt: string;
  here: boolean;
}

export interface SignedInView {
  person: PersonView;
  token: string;
  key?: ServerKey | null;
}

export type SiteAccess = 'open' | 'free' | 'members';

export interface SiteField {
  id: string;
  label: string;
  kind: FieldKind;
  start: string | null;
  choices: FieldChoice[] | null;
  main: boolean;
  text: string | null;
}

export interface SiteFile {
  text: string;
}

export interface SiteFileRead {
  site: SiteView | null;
  problem: string | null;
}

export type SiteHow = 'newznab' | 'torznab' | 'feed' | 'builtIn' | 'file';

export interface SiteListFrom {
  name: string;
  address: string;
}

export interface SiteListView {
  at: string | null;
  version: string | null;
  write: string | null;
  report: string | null;
  offer: string | null;
  from: SiteListFrom | null;
  problem: string | null;
}

export interface SiteLook {
  address: string;
  program: string | null;
}

export interface SiteLooked {
  site: SiteView;
  file: string | null;
  runs: string;
}

export interface SiteView {
  id: string;
  name: string;
  text: string;
  address: string;
  how: SiteHow;
  way: SiteWay;
  access: SiteAccess;
  protocol: Protocol;
  movies: boolean;
  series: boolean;
  language: string | null;
  asksCode: boolean;
  rule: ShareRule | null;
  notReady: string | null;
  checks: boolean;
  lasts: string | null;
  alike: number;
  fields: SiteField[] | null;
  addresses: string[] | null;
  nameOnly: boolean;
}

export type SiteWay = 'nothing' | 'key' | 'login' | 'cookie';

export interface SitesView {
  sites: SiteView[];
  list: SiteListView | null;
  programs: string[] | null;
}

export interface Standing {
  kind: StandingKind;
  requestId: string | null;
  state: RequestState | null;
  seasonsHere: number;
  seasonsMissing: number;
  percent: number;
  stuck: Stuck | null;
  holdUntil: string | null;
  paused: boolean;
}

export type StandingKind = 'none' | 'onTheWay' | 'part' | 'here';

export type StartWhen = 'now' | 'tonight' | 'at';

export type StepState = 'wait' | 'run' | 'ok' | 'bad' | 'ask';

export interface StorageDisk {
  path: string;
  name: string | null;
  kind: string | null;
  state: DiskState;
  free: number | null;
  total: number | null;
  movies: number;
  series: number;
  unnamed: number;
  downloads: number;
  other: number | null;
  titles: number;
  lately: number;
  latelyTitles: number;
  folders: StorageFolder[];
}

export interface StorageFolder {
  path: string;
  use: StorageUse;
  titles: number;
  size: number;
}

export interface StoragePage {
  titles: StorageTitle[];
  total: number;
  size: number;
}

export interface StoragePart {
  path: string;
  size: number;
}

export interface StorageQuality {
  resolution: number | null;
  titles: number;
  size: number;
  movies: number;
  moviesSize: number;
}

export interface StorageTitle {
  title: TitleRef;
  size: number;
  resolution: number | null;
  addedAt: string;
  parts: StoragePart[];
}

export type StorageUse = 'movies' | 'series' | 'unfinished' | 'finished';

export interface StorageView {
  disks: StorageDisk[];
  titles: number;
  movies: number;
  series: number;
  size: number;
  qualities: StorageQuality[];
}

export interface StrayView {
  title: TitleRef;
  path: string;
}

export interface StraysView {
  count: number;
  first: StrayView[];
}

export interface StreamingView {
  country: string;
  services: Choice[];
  credit: string;
}

export interface Stuck {
  code: StuckCode;
  text: string;
  unfinished: boolean;
  missing: boolean;
}

export type StuckCode = 'nothing' | 'stalled' | 'client' | 'space' | 'check' | 'sites';

export interface SubtitleChange {
  id: string;
  at: string;
  title: TitleRef;
  season: number | null;
  episode: number | null;
  language: SubtitleLanguage;
  text: string;
  by: PersonRef | null;
  undone: boolean;
  canUndo: boolean;
}

export interface SubtitleCredit {
  text: string;
  name: string;
  url: string;
}

export interface SubtitleDetail {
  language: TitleLanguage;
  piece: SubtitlePiece;
  lines: SubtitleLine[];
}

export interface SubtitleDone {
  undo: string | null;
  piece: SubtitlePiece;
}

export interface SubtitleFile {
  ticket: string | null;
  name: string;
  problem: ProblemView | null;
  looks: SubtitleLanguage | null;
  steps: TrialStep[];
  lines: SubtitleLine[];
  stem: string | null;
}

export type SubtitleFit = 'sure' | 'likely';

export type SubtitleFrom = 'service' | 'film' | 'hand' | 'file' | 'copy';

export interface SubtitleHistory {
  changes: SubtitleChange[];
  total: number;
}

export interface SubtitleLack {
  language: SubtitleLanguage;
  episodes: number;
}

export interface SubtitleLanguage {
  code: string;
  name: string;
}

export interface SubtitleLine {
  at: number;
  text: string;
}

export interface SubtitleLook {
  season: number | null;
  episodes: number[] | null;
}

export interface SubtitleNeed {
  id: string;
  kind: SubtitleNeedKind;
  titles: number;
  path: string | null;
  title: TitleRef | null;
  season: number | null;
  episode: number | null;
  language: SubtitleLanguage | null;
  by: PersonRef | null;
}

export type SubtitleNeedKind = 'signIn' | 'folder' | 'outOfStep' | 'key';

export interface SubtitleOffer {
  id: string;
  title: string;
  best: boolean;
  taken: boolean;
  why: SubtitleReason[];
}

export interface SubtitleOffers {
  offers: SubtitleOffer[];
  noneFits: boolean;
  left: number;
  goesOnAt: string | null;
}

export interface SubtitlePiece {
  season: number | null;
  episode: number | null;
  state: SubtitleState;
  step: SubtitleStep | null;
  found: number | null;
  from: SubtitleFrom | null;
  fit: SubtitleFit | null;
  movedBy: number | null;
  at: string | null;
  sounds: boolean;
  foreign: boolean;
  tries: number;
  passedOver: number;
  lastAt: string | null;
  nextAt: string | null;
  mine: boolean;
  saidBy: PersonRef | null;
  file: string | null;
}

export interface SubtitleReader {
  person: PersonRef;
  languages: SubtitleLanguage[];
  sounds: boolean;
}

export interface SubtitleReason {
  tone: ReasonTone;
  text: string;
}

export type SubtitleService = 'off' | 'fine' | 'usedUp' | 'refused' | 'away';

export interface SubtitleSettings {
  service: SubtitleService;
  user: string | null;
  used: number;
  most: number;
  goesOnAt: string | null;
  since: string | null;
  home: string[];
  skip: boolean;
  foreign: boolean;
  sounds: boolean;
  old: boolean;
  all: SubtitleLanguage[];
  readers: SubtitleReader[];
  waiting: number;
  oldCount: number;
  sweep: SubtitleSweep | null;
  locked: LockedFolder[];
  last: SubtitleChange | null;
  credit: SubtitleCredit;
  key: string | null;
  keyFixed: boolean;
  keyRefused: boolean;
}

export interface SubtitleSignIn {
  user: string;
  password: string;
  key: string | null;
}

export interface SubtitleStart {
  ticket: string;
  old: boolean | null;
}

export type SubtitleState = 'inside' | 'here' | 'wrong' | 'looking' | 'notNeeded' | 'notSaved' | 'noneYet' | 'waiting' | 'usedUp' | 'refused' | 'away' | 'off' | 'older';

export type SubtitleStep = 'asking' | 'comparing' | 'saving';

export interface SubtitleSweep {
  done: number;
  of: number;
}

export interface SubtitleTell {
  on: boolean;
}

export interface SubtitleTrial {
  trial: Trial;
  ticket: string | null;
  most: number | null;
}

export type SubtitleWrong = 'step' | 'letters' | 'other' | 'poor';

export interface SubtitlesView {
  service: SubtitleService;
  left: number | null;
  most: number | null;
  goesOnAt: string | null;
  since: string | null;
  boss: string;
  home: SubtitleLanguage[];
  mine: SubtitleLanguage[];
  credit: SubtitleCredit | null;
  keyRefused: boolean;
}

export interface SwapCopy {
  offerId: string | null;
  season: number | null;
  kind: WrongKind | null;
  old: OldFile | null;
}

export interface TagCount {
  tag: string;
  name: string;
  from: string;
  titles: number;
}

export interface TagView {
  tag: string;
  name: string;
  on: boolean;
}

export interface TagsChange {
  upperWins: boolean | null;
  ask: CheckWhen | null;
  order: string[] | null;
}

export interface TagsView {
  rules: RuleView[];
  tags: TagCount[];
  upperWins: boolean;
  ask: CheckWhen;
  folders: PlaceChoice[];
}

export interface TakeFile {
  path: string;
}

export interface TakeLink {
  link: string;
  anyway: boolean;
}

export interface TakeRelease {
  offerId: string;
  anyway: boolean;
  old: OldFile | null;
}

export interface TakenPicture {
  picture: string;
  person: PictureHolder;
}

export interface TakenPictures {
  taken: TakenPicture[];
}

export interface TestFailure {
  code: string;
  title: string;
  text: string;
  field: string | null;
  fix: TestFix | null;
}

export interface TestFix {
  kind: FixKind;
  label: string;
  value: string | null;
}

export interface TestResult {
  steps: TestStep[];
  indexer: IndexerView | null;
  problem: TestFailure | null;
  asksCode: boolean;
}

export interface TestStep {
  title: string;
  text: string | null;
  state: StepState;
}

export interface TimingView {
  against: SubtitleLanguage | null;
  lines: number;
  before: number;
  after: number;
  move: number;
  stretch: number;
  from: number;
  to: number;
  others: WordSpan[];
  words: WordSpan[];
  countsFrom: number;
  counts: number[];
}

export interface TitleAsk {
  titleId: string;
  kind: TitleKind;
  titleName: string;
  year: number | null;
  mayAsk: boolean;
  needsYes: boolean;
  boss: string;
  here: boolean;
  comes: string | null;
  request: TitleRequest | null;
  mine: boolean;
  mayWithdraw: boolean;
  wasDeclined: boolean;
  declinedBecause: string | null;
  left: AsksLeft;
  seasons: AskSeason[];
  forecast: Forecast | null;
  looking: boolean;
  choices: QualityChoices | null;
}

export interface TitleCard {
  id: string;
  kind: TitleKind;
  name: string;
  year: number | null;
  overview: string;
  rating: number | null;
  genres: string[];
  standing: Standing;
  hasPoster: boolean;
  hasBackdrop: boolean;
  hasLettering: boolean;
  ink?: LetteringInk | null;
  minutes: number | null;
  seasons: number | null;
  comes: string | null;
  glimpse?: boolean;
  news?: string | null;
  age?: AgeRating | null;
  awards?: string | null;
}

export interface TitleFile {
  path: string;
  size: number;
  set: string;
  episodes: EpisodeRef[];
  facts: ReleaseFacts;
}

export type TitleKind = 'movie' | 'series';

export interface TitleLanguage {
  language: SubtitleLanguage;
  home: boolean;
  mine: boolean;
  told: boolean;
  pieces: SubtitlePiece[];
}

export interface TitlePage {
  titles: TitleCard[];
  page: number;
  pages: number;
  total: number;
  oldSince: string | null;
}

export interface TitleRef {
  id: string;
  kind: TitleKind;
  name: string;
  year: number | null;
}

export interface TitleRequest {
  id: string | null;
  state: RequestState;
  percent: number;
  minutesLeft: number | null;
  stuck: Stuck | null;
  holdUntil: string | null;
  paused: boolean;
  by: PersonRef[];
  seasons: number[];
  episodes: EpisodeRef[];
  swap: boolean;
}

export interface TitleSeen {
  titleId: string;
  watched: boolean;
  part: number | null;
}

export type TitleStatus = 'rumored' | 'planned' | 'inProduction' | 'postProduction' | 'pilot' | 'released' | 'returning' | 'ended' | 'canceled';

export interface TitleSubtitles {
  titleId: string;
  kind: TitleKind;
  here: boolean;
  languages: TitleLanguage[];
  gets: SubtitleLanguage[];
}

export interface TitleView {
  id: string;
  kind: TitleKind;
  name: string;
  originalName: string;
  overview: string;
  year: number | null;
  lastYear: number | null;
  released: string | null;
  running: boolean;
  minutes: number | null;
  rating: number | null;
  genres: string[];
  language: string;
  by: Credit[];
  cast: Credit[];
  trailer: string | null;
  seasons: SeasonView[];
  next: EpisodeView | null;
  standing: Standing;
  request: RequestView | null;
  copy: CopyView | null;
  files: TitleFile[] | null;
  addedAt: string | null;
  goneAt: string | null;
  owners: string[];
  hasPoster: boolean;
  oldSince: string | null;
  frees: number | null;
  hasBackdrop: boolean;
  hasLettering: boolean;
  ink?: LetteringInk | null;
  glimpse?: boolean;
  scores: Score[];
  scoreCredits: string[];
  awards: string | null;
  trailers: TrailerView[];
  videos?: VideoView[];
  scenes?: number;
  tagline: string | null;
  status: TitleStatus | null;
  age: AgeRating | null;
  warnings?: string[];
  alike?: boolean;
  countries: string[];
  studios: string[];
  networks: string[];
  collection: CollectionPart | null;
  streaming: StreamingView | null;
  people?: Credit[];
  everybody?: number | null;
}

export interface TitleWith {
  title: TitleCard;
  names: string[];
}

export interface TrackSound {
  language: string | null;
  name: string;
  channels: number;
  atmos: boolean;
  describes: boolean;
  comment: boolean;
}

export interface TrackWords {
  language: string | null;
  name: string;
  sounds: boolean;
  forced: boolean;
}

export interface TrailerView {
  key: string;
  name: string;
  language: string | null;
  official: boolean;
}

export interface Trial {
  steps: TrialStep[];
  problem: ProblemView | null;
  fix: string | null;
}

export interface TrialStep {
  text: string;
  say: string | null;
  ok: boolean;
}

export type TroubleKind = 'key' | 'cookie' | 'signIn' | 'code' | 'locked' | 'moved' | 'page' | 'limit' | 'down';

export interface TryResult {
  titleName: string;
  seasons: number[];
  qualityId: string;
  offers: OfferView[];
  asked: AskedSite[];
  notAsked: QuietSite[];
}

export interface TrySearch {
  titleId: string;
  qualityId: string | null;
  season: number | null;
  indexerId: string | null;
  offers: OfferView[] | null;
}

export interface UndoPress {
  ids: string[];
}

export interface UnsureAnswer {
  titleId: string | null;
}

export interface UnsureView {
  id: string;
  file: string;
  files: number;
  size: number;
  kind: TitleKind;
  read: string;
  guesses: TitleCard[];
}

export type UpdateStage = 'backup' | 'download' | 'start' | 'check';

export interface UpdateView {
  newer: string | null;
  news: string[];
  byButton: boolean;
  command: string | null;
  step: UpdateStage | null;
  failed: string | null;
  why: string | null;
  lookedAt: string | null;
  trouble: string | null;
  canCheck: boolean;
}

export type VideoKind = 'trailer' | 'teaser' | 'clip' | 'featurette' | 'behind' | 'bloopers' | 'other';

export interface VideoView {
  key: string;
  name: string;
  kind: VideoKind;
  language: string | null;
  official: boolean;
}

export interface WatchView {
  next: EpisodeRef;
  percent: number;
  seen: EpisodeRef[];
  link: string | null;
}

export interface WatchedForm {
  on: boolean;
  season: number | null;
  episode: number | null;
}

export interface WhoForm {
  address: string;
  nonce: string;
}

export interface WhoView {
  signature: string;
}

export interface WordSpan {
  at: number;
  long: number;
}

export interface WrongAnswered {
  outcome: WrongOutcome;
  letters: number;
  piece: SubtitlePiece;
}

export type WrongKind = 'language' | 'subtitles' | 'picture' | 'other';

export type WrongOutcome = 'timing' | 'fixed' | 'right' | 'replacing' | 'noted';

export interface WrongPage {
  titleId: string;
  here: boolean;
  mine: boolean;
  boss: string;
  reports: WrongView[];
  busy: boolean;
  haveResolution: number | null;
  haveSize: number;
}

export interface WrongView {
  id: string;
  titleId: string;
  titleName: string;
  kind: WrongKind;
  by: PersonRef;
  at: string;
}
