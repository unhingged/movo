CREATE TABLE "CatalogueAnswers" (
    "Key" TEXT NOT NULL CONSTRAINT "PK_CatalogueAnswers" PRIMARY KEY,
    "Json" TEXT NOT NULL,
    "At" INTEGER NOT NULL
);
CREATE TABLE "CatalogueFaces" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_CatalogueFaces" PRIMARY KEY,
    "Path" TEXT NOT NULL,
    "At" INTEGER NOT NULL
);
CREATE TABLE "CatalogueFolders" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_CatalogueFolders" PRIMARY KEY,
    "Path" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "QualityId" TEXT NULL,
    "Tag" TEXT NULL,
    "AddedAt" INTEGER NOT NULL,
    "ReadAt" INTEGER NULL,
    "State" TEXT NOT NULL,
    "DiskSize" INTEGER NULL,
    "Vanished" INTEGER NOT NULL
);
CREATE TABLE "CatalogueKnown" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_CatalogueKnown" PRIMARY KEY,
    "Kind" TEXT NOT NULL,
    "Name" TEXT NOT NULL,
    "Year" INTEGER NULL,
    "Overview" TEXT NOT NULL,
    "Rating" REAL NULL,
    "Genres" TEXT NOT NULL,
    "Poster" TEXT NULL,
    "Backdrop" TEXT NULL,
    "At" INTEGER NOT NULL
);
CREATE TABLE "CatalogueSets" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_CatalogueSets" PRIMARY KEY,
    "FolderId" TEXT NOT NULL,
    "Guesses" TEXT NOT NULL,
    "Read" TEXT NOT NULL,
    "Said" INTEGER NOT NULL,
    "TitleId" TEXT NULL
);
CREATE TABLE "CatalogueTitles" (
    "TitleId" TEXT NOT NULL CONSTRAINT "PK_CatalogueTitles" PRIMARY KEY,
    "Kind" TEXT NOT NULL,
    "Name" TEXT NOT NULL,
    "AddedAt" INTEGER NOT NULL,
    "FoundAt" INTEGER NOT NULL,
    "Size" INTEGER NOT NULL,
    "Resolution" INTEGER NULL,
    "SeasonsHere" INTEGER NOT NULL,
    "SeasonsMissing" INTEGER NOT NULL,
    "EpisodesMissing" INTEGER NOT NULL,
    "GoneAt" INTEGER NULL
);
CREATE TABLE "Copied" (
    "Path" TEXT NOT NULL CONSTRAINT "PK_Copied" PRIMARY KEY,
    "TitleId" TEXT NOT NULL,
    "JobId" TEXT NOT NULL,
    "From" TEXT NOT NULL,
    "Was" TEXT NULL,
    "Stamp" TEXT NOT NULL,
    "Sum" TEXT NULL,
    "Moves" INTEGER NOT NULL,
    "At" INTEGER NOT NULL,
    "Kept" TEXT NULL
);
CREATE TABLE "Correction" (
    "TitleId" TEXT NOT NULL CONSTRAINT "PK_Correction" PRIMARY KEY,
    "Tags" TEXT NOT NULL
);
CREATE TABLE "Downloads" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Downloads" PRIMARY KEY,
    "RequestId" TEXT NOT NULL,
    "From" TEXT NULL,
    "Name" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "Seasons" TEXT NOT NULL,
    "Episodes" TEXT NOT NULL,
    "FolderId" TEXT NULL,
    "Protocol" TEXT NOT NULL,
    "File" BLOB NULL,
    "Magnet" TEXT NULL,
    "ShareRatio" REAL NULL,
    "ShareMinutes" INTEGER NULL,
    "App" TEXT NULL,
    "AppId" TEXT NULL,
    "InApp" INTEGER NOT NULL,
    "Direct" INTEGER NOT NULL,
    "Stage" TEXT NOT NULL,
    "At" INTEGER NOT NULL,
    "MovedAt" INTEGER NOT NULL,
    "EndedAt" INTEGER NULL,
    "Percent" REAL NOT NULL,
    "Size" INTEGER NOT NULL,
    "Speed" INTEGER NOT NULL,
    "SecondsLeft" INTEGER NULL,
    "Paused" INTEGER NOT NULL,
    "Held" INTEGER NULL,
    "Detail" TEXT NOT NULL,
    "Stuck" TEXT NULL,
    "Trouble" TEXT NULL,
    "Files" TEXT NOT NULL,
    "Tags" TEXT NOT NULL,
    "Doubt" TEXT NULL,
    "Instead" TEXT NULL,
    "Film" TEXT NULL,
    "CheckedBy" TEXT NULL,
    "Plan" TEXT NOT NULL,
    "Before" TEXT NULL,
    "Back" TEXT NULL,
    "Stayed" TEXT NULL,
    "Replaced" INTEGER NOT NULL,
    "Old" TEXT NULL,
    "Say" TEXT NOT NULL
);
CREATE TABLE "FeedItem" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_FeedItem" PRIMARY KEY,
    "IndexerId" TEXT NOT NULL,
    "Hit" TEXT NOT NULL,
    "Link" TEXT NOT NULL,
    "At" INTEGER NOT NULL
);
CREATE TABLE "Filed" (
    "Path" TEXT NOT NULL CONSTRAINT "PK_Filed" PRIMARY KEY,
    "TitleId" TEXT NOT NULL,
    "JobId" TEXT NOT NULL,
    "Stamp" TEXT NOT NULL,
    "Size" INTEGER NOT NULL,
    "Kind" TEXT NOT NULL,
    "Episodes" TEXT NOT NULL,
    "At" INTEGER NOT NULL
);
CREATE TABLE "Happening" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Happening" PRIMARY KEY,
    "At" INTEGER NOT NULL,
    "Title" TEXT NOT NULL,
    "Text" TEXT NOT NULL,
    "Problem" INTEGER NOT NULL
);
CREATE TABLE "Indexer" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Indexer" PRIMARY KEY,
    "Site" TEXT NOT NULL,
    "Name" TEXT NOT NULL,
    "Address" TEXT NOT NULL,
    "ListId" TEXT NULL,
    "File" TEXT NULL,
    "Protocol" TEXT NOT NULL,
    "Secret" TEXT NULL,
    "User" TEXT NULL,
    "ByCookie" INTEGER NOT NULL,
    "Helper" TEXT NULL,
    "Proxy" TEXT NULL,
    "SecretAt" INTEGER NULL,
    "AddedAt" INTEGER NOT NULL,
    "On" INTEGER NOT NULL,
    "Movies" INTEGER NOT NULL,
    "Series" INTEGER NOT NULL,
    "When" TEXT NOT NULL,
    "LeastSeeds" INTEGER NOT NULL,
    "Share" TEXT NOT NULL,
    "Own" TEXT NULL,
    "Cap" INTEGER NULL,
    "SiteCap" INTEGER NULL,
    "OthersAsked" INTEGER NULL,
    "OthersAskedAt" INTEGER NULL,
    "Skipped" TEXT NOT NULL,
    "EveryMinutes" INTEGER NOT NULL,
    "Caps" TEXT NULL,
    "Milliseconds" INTEGER NULL,
    "ReadAt" INTEGER NULL,
    "Trouble" TEXT NULL,
    "TroubleAt" INTEGER NULL,
    "Note" TEXT NULL,
    "MovedTo" TEXT NULL,
    "Until" INTEGER NULL,
    "Failures" INTEGER NOT NULL
);
CREATE TABLE "IndexerCount" (
    "IndexerId" TEXT NOT NULL,
    "Day" TEXT NOT NULL,
    "Asked" INTEGER NOT NULL,
    "Found" INTEGER NOT NULL,
    "Taken" INTEGER NOT NULL,
    CONSTRAINT "PK_IndexerCount" PRIMARY KEY ("IndexerId", "Day")
);
CREATE TABLE "Invite" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Invite" PRIMARY KEY,
    "SecretHash" TEXT NOT NULL,
    "Locked" TEXT NULL,
    "ById" TEXT NOT NULL,
    "Role" TEXT NOT NULL,
    "Limit" TEXT NULL,
    "SkipsApproval" INTEGER NOT NULL,
    "Times" INTEGER NOT NULL,
    "Used" INTEGER NOT NULL,
    "MadeAt" INTEGER NOT NULL,
    "EndsAt" INTEGER NOT NULL,
    "SentTo" TEXT NULL,
    "Withdrawn" INTEGER NOT NULL
);
CREATE TABLE "KeptOffer" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_KeptOffer" PRIMARY KEY,
    "IndexerId" TEXT NULL,
    "Offer" TEXT NOT NULL,
    "Link" TEXT NOT NULL,
    "Rule" TEXT NULL,
    "At" INTEGER NOT NULL
);
CREATE TABLE "Once" (
    "Hash" TEXT NOT NULL CONSTRAINT "PK_Once" PRIMARY KEY,
    "PersonId" TEXT NOT NULL,
    "RequestId" TEXT NULL,
    "Wants" TEXT NULL,
    "Message" TEXT NULL,
    "Approve" INTEGER NOT NULL,
    "Until" INTEGER NOT NULL
);
CREATE TABLE "Outgoing" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Outgoing" PRIMARY KEY,
    "Way" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "PersonId" TEXT NULL,
    "To" TEXT NOT NULL,
    "Payload" TEXT NULL,
    "Subject" TEXT NULL,
    "About" TEXT NULL,
    "At" INTEGER NOT NULL,
    "Until" INTEGER NOT NULL,
    "NextAt" INTEGER NOT NULL,
    "Tries" INTEGER NOT NULL,
    "UnsureSince" INTEGER NULL,
    "SentAt" INTEGER NULL,
    "FailedAt" INTEGER NULL,
    "Why" TEXT NULL
);
CREATE TABLE "People" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_People" PRIMARY KEY,
    "Name" TEXT COLLATE NOCASE NOT NULL,
    "Email" TEXT NULL,
    "Picture" TEXT NULL,
    "Role" TEXT NOT NULL,
    "SkipsApproval" INTEGER NOT NULL,
    "Limit" TEXT NULL,
    "PasswordHash" TEXT NULL,
    "JellyfinId" TEXT NULL,
    "JoinedAt" INTEGER NOT NULL,
    "SeenAt" INTEGER NULL
);
CREATE TABLE "PlayFilms" (
    "Path" TEXT NOT NULL CONSTRAINT "PK_PlayFilms" PRIMARY KEY,
    "Size" INTEGER NOT NULL,
    "ChangedAt" INTEGER NOT NULL,
    "Facts" TEXT NOT NULL,
    "Cuts" TEXT NULL
);
CREATE TABLE "RequestFollows" (
    "TitleId" TEXT NOT NULL CONSTRAINT "PK_RequestFollows" PRIMARY KEY,
    "Get" INTEGER NOT NULL,
    "Since" TEXT NOT NULL,
    "Tell" TEXT NOT NULL,
    "LookAt" INTEGER NULL
);
CREATE TABLE "RequestLooks" (
    "TitleId" TEXT NOT NULL CONSTRAINT "PK_RequestLooks" PRIMARY KEY,
    "At" INTEGER NOT NULL,
    "Scopes" TEXT NOT NULL,
    "Offers" TEXT NOT NULL,
    "Asked" INTEGER NOT NULL,
    "Answered" INTEGER NOT NULL
);
CREATE TABLE "RequestRefusals" (
    "TitleId" TEXT NOT NULL,
    "Key" TEXT NOT NULL,
    "At" INTEGER NOT NULL,
    CONSTRAINT "PK_RequestRefusals" PRIMARY KEY ("TitleId", "Key")
);
CREATE TABLE "Requests" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Requests" PRIMARY KEY,
    "TitleId" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "TitleName" TEXT NOT NULL,
    "Year" INTEGER NULL,
    "OpenFor" TEXT NULL,
    "AskedBy" TEXT NULL,
    "AskedAt" INTEGER NOT NULL,
    "State" TEXT NOT NULL,
    "Wish" TEXT NOT NULL,
    "Was" TEXT NULL,
    "Pieces" TEXT NOT NULL,
    "More" TEXT NULL,
    "Swap" INTEGER NOT NULL,
    "Followed" INTEGER NOT NULL,
    "HoldUntil" INTEGER NULL,
    "Paused" INTEGER NOT NULL,
    "Stuck" TEXT NULL,
    "Looking" INTEGER NOT NULL,
    "LookAt" INTEGER NULL,
    "Looks" INTEGER NOT NULL,
    "DeclinedBecause" TEXT NULL,
    "FileProblem" TEXT NULL,
    "Both" TEXT NULL,
    "Note" TEXT NULL,
    "DoneAt" INTEGER NULL,
    "GoneAt" INTEGER NULL,
    "Rest" TEXT NULL,
    "Turn" INTEGER NOT NULL,
    "Before" TEXT NULL,
    "UndoUntil" INTEGER NULL,
    "UndoBy" TEXT NULL,
    "CompareAt" INTEGER NULL,
    "DueAt" INTEGER NULL
);
CREATE TABLE "RequestTellings" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_RequestTellings" PRIMARY KEY AUTOINCREMENT,
    "RequestId" TEXT NULL,
    "Note" TEXT NOT NULL,
    "At" INTEGER NOT NULL,
    "After" INTEGER NOT NULL,
    "Grown" TEXT NULL
);
CREATE TABLE "RequestWrongs" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_RequestWrongs" PRIMARY KEY,
    "TitleId" TEXT NOT NULL,
    "TitleName" TEXT NOT NULL,
    "PersonId" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "At" INTEGER NOT NULL,
    "DoneAt" INTEGER NULL
);
CREATE TABLE "Settings" (
    "Key" TEXT NOT NULL CONSTRAINT "PK_Settings" PRIMARY KEY,
    "Json" TEXT NOT NULL
);
CREATE TABLE "ToldKey" (
    "Key" TEXT NOT NULL CONSTRAINT "PK_ToldKey" PRIMARY KEY,
    "At" INTEGER NOT NULL
);
CREATE TABLE "CatalogueFiles" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_CatalogueFiles" PRIMARY KEY AUTOINCREMENT,
    "FolderId" TEXT NOT NULL,
    "Path" TEXT NOT NULL,
    "SetId" TEXT NOT NULL,
    "Size" INTEGER NOT NULL,
    "ChangedAt" INTEGER NOT NULL,
    "AddedAt" INTEGER NOT NULL,
    "State" TEXT NOT NULL,
    "TitleId" TEXT NULL,
    "Facts" TEXT NOT NULL,
    "Episodes" TEXT NOT NULL,
    "Subtitles" TEXT NOT NULL,
    "Lies" TEXT NULL,
    CONSTRAINT "FK_CatalogueFiles_CatalogueFolders_FolderId" FOREIGN KEY ("FolderId") REFERENCES "CatalogueFolders" ("Id") ON DELETE CASCADE
);
CREATE TABLE "KnownDevice" (
    "PersonId" TEXT NOT NULL,
    "Device" TEXT NOT NULL,
    CONSTRAINT "PK_KnownDevice" PRIMARY KEY ("PersonId", "Device"),
    CONSTRAINT "FK_KnownDevice_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "Missed" (
    "PersonId" TEXT NOT NULL CONSTRAINT "PK_Missed" PRIMARY KEY,
    "At" INTEGER NOT NULL,
    CONSTRAINT "FK_Missed_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "NoteRow" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_NoteRow" PRIMARY KEY,
    "PersonId" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "Text" TEXT NOT NULL,
    "TitleId" TEXT NULL,
    "Link" TEXT NULL,
    "At" INTEGER NOT NULL,
    "ReadAt" INTEGER NULL,
    CONSTRAINT "FK_NoteRow_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "PasswordReset" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_PasswordReset" PRIMARY KEY,
    "SecretHash" TEXT NOT NULL,
    "CodeHash" TEXT NULL,
    "ByHand" INTEGER NOT NULL,
    "PersonId" TEXT NOT NULL,
    "MadeAt" INTEGER NOT NULL,
    "EndsAt" INTEGER NOT NULL,
    "Wrong" INTEGER NOT NULL,
    "Used" INTEGER NOT NULL,
    CONSTRAINT "FK_PasswordReset_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "PlayChoices" (
    "PersonId" TEXT NOT NULL,
    "TitleId" TEXT NOT NULL,
    "Sound" TEXT NULL,
    "Describes" INTEGER NOT NULL,
    "Subtitle" TEXT NULL,
    "Sounds" INTEGER NOT NULL,
    CONSTRAINT "PK_PlayChoices" PRIMARY KEY ("PersonId", "TitleId"),
    CONSTRAINT "FK_PlayChoices_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "PlayPlaces" (
    "PersonId" TEXT NOT NULL,
    "TitleId" TEXT NOT NULL,
    "Season" INTEGER NOT NULL,
    "Episode" INTEGER NOT NULL,
    "At" REAL NULL,
    "Length" REAL NULL,
    "Times" INTEGER NOT NULL,
    "WatchedAt" INTEGER NULL,
    "PlayedAt" INTEGER NULL,
    CONSTRAINT "PK_PlayPlaces" PRIMARY KEY ("PersonId", "TitleId", "Season", "Episode"),
    CONSTRAINT "FK_PlayPlaces_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "PlayTakenOut" (
    "PersonId" TEXT NOT NULL,
    "TitleId" TEXT NOT NULL,
    "At" INTEGER NOT NULL,
    CONSTRAINT "PK_PlayTakenOut" PRIMARY KEY ("PersonId", "TitleId"),
    CONSTRAINT "FK_PlayTakenOut_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "Reaches" (
    "PersonId" TEXT NOT NULL CONSTRAINT "PK_Reaches" PRIMARY KEY,
    "PhoneOn" INTEGER NOT NULL,
    "Own" INTEGER NOT NULL,
    "Topic" TEXT NULL,
    "Choices" TEXT NOT NULL,
    CONSTRAINT "FK_Reaches_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "Sessions" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Sessions" PRIMARY KEY,
    "PersonId" TEXT NOT NULL,
    "TokenHash" TEXT NOT NULL,
    "Device" TEXT NOT NULL,
    "StartedAt" INTEGER NOT NULL,
    "SeenAt" INTEGER NOT NULL,
    CONSTRAINT "FK_Sessions_People_PersonId" FOREIGN KEY ("PersonId") REFERENCES "People" ("Id") ON DELETE CASCADE
);
CREATE TABLE "RequestAskers" (
    "RequestId" TEXT NOT NULL,
    "PersonId" TEXT NOT NULL,
    "At" INTEGER NOT NULL,
    CONSTRAINT "PK_RequestAskers" PRIMARY KEY ("RequestId", "PersonId"),
    CONSTRAINT "FK_RequestAskers_Requests_RequestId" FOREIGN KEY ("RequestId") REFERENCES "Requests" ("Id") ON DELETE CASCADE
);
CREATE TABLE "RequestFetches" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_RequestFetches" PRIMARY KEY,
    "RequestId" TEXT NOT NULL,
    "Offer" TEXT NOT NULL,
    "Brings" TEXT NOT NULL,
    "State" TEXT NOT NULL,
    "ByHand" INTEGER NOT NULL,
    "Grab" TEXT NULL,
    "File" TEXT NULL,
    "Old" TEXT NULL,
    "DownloadId" TEXT NULL,
    "Percent" REAL NOT NULL,
    "BytesPerSecond" INTEGER NOT NULL,
    "SecondsLeft" INTEGER NULL,
    "Paused" INTEGER NOT NULL,
    "PauseWanted" INTEGER NULL,
    "PauseSentAt" INTEGER NULL,
    "Stuck" TEXT NULL,
    "CheckId" TEXT NULL,
    "StalledAt" INTEGER NULL,
    "TryAt" INTEGER NULL,
    "Tries" INTEGER NOT NULL,
    "At" INTEGER NOT NULL,
    "LeaveAt" INTEGER NULL,
    CONSTRAINT "FK_RequestFetches_Requests_RequestId" FOREIGN KEY ("RequestId") REFERENCES "Requests" ("Id") ON DELETE CASCADE
);
CREATE TABLE "RequestQuestions" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_RequestQuestions" PRIMARY KEY,
    "RequestId" TEXT NOT NULL,
    "FromId" TEXT NOT NULL,
    "ToId" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "Text" TEXT NOT NULL,
    "Yes" TEXT NOT NULL,
    "Answer" INTEGER NULL,
    "At" INTEGER NOT NULL,
    CONSTRAINT "FK_RequestQuestions_Requests_RequestId" FOREIGN KEY ("RequestId") REFERENCES "Requests" ("Id") ON DELETE CASCADE
);
CREATE TABLE "RequestSteps" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_RequestSteps" PRIMARY KEY AUTOINCREMENT,
    "RequestId" TEXT NOT NULL,
    "At" INTEGER NOT NULL,
    "Text" TEXT NOT NULL,
    "Plain" TEXT NULL,
    CONSTRAINT "FK_RequestSteps_Requests_RequestId" FOREIGN KEY ("RequestId") REFERENCES "Requests" ("Id") ON DELETE CASCADE
);
CREATE TABLE "PlayEvens" (
    "SessionId" TEXT NOT NULL CONSTRAINT "PK_PlayEvens" PRIMARY KEY,
    "Even" TEXT NOT NULL,
    CONSTRAINT "FK_PlayEvens_Sessions_SessionId" FOREIGN KEY ("SessionId") REFERENCES "Sessions" ("Id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "IX_CatalogueFolders_Path" ON "CatalogueFolders" ("Path");
CREATE INDEX "IX_Copied_JobId" ON "Copied" ("JobId");
CREATE INDEX "IX_Downloads_AppId" ON "Downloads" ("AppId");
CREATE INDEX "IX_Downloads_From" ON "Downloads" ("From");
CREATE INDEX "IX_Downloads_RequestId_Name" ON "Downloads" ("RequestId", "Name");
CREATE INDEX "IX_Downloads_Stage" ON "Downloads" ("Stage");
CREATE INDEX "IX_FeedItem_IndexerId" ON "FeedItem" ("IndexerId");
CREATE INDEX "IX_Filed_JobId" ON "Filed" ("JobId");
CREATE INDEX "IX_Filed_TitleId" ON "Filed" ("TitleId");
CREATE INDEX "IX_Happening_At" ON "Happening" ("At");
CREATE UNIQUE INDEX "IX_Invite_SecretHash" ON "Invite" ("SecretHash");
CREATE INDEX "IX_KeptOffer_At" ON "KeptOffer" ("At");
CREATE INDEX "IX_Once_Until" ON "Once" ("Until");
CREATE INDEX "IX_Outgoing_NextAt" ON "Outgoing" ("NextAt");
CREATE UNIQUE INDEX "IX_People_Name" ON "People" ("Name");
CREATE UNIQUE INDEX "IX_People_Picture" ON "People" ("Picture");
CREATE INDEX "IX_Requests_DueAt" ON "Requests" ("DueAt");
CREATE UNIQUE INDEX "IX_Requests_OpenFor" ON "Requests" ("OpenFor");
CREATE INDEX "IX_Requests_State_AskedAt" ON "Requests" ("State", "AskedAt");
CREATE INDEX "IX_Requests_State_DoneAt" ON "Requests" ("State", "DoneAt");
CREATE INDEX "IX_Requests_TitleId" ON "Requests" ("TitleId");
CREATE INDEX "IX_RequestTellings_After" ON "RequestTellings" ("After");
CREATE INDEX "IX_RequestWrongs_TitleId" ON "RequestWrongs" ("TitleId");
CREATE INDEX "IX_CatalogueFiles_FolderId" ON "CatalogueFiles" ("FolderId");
CREATE UNIQUE INDEX "IX_CatalogueFiles_Path" ON "CatalogueFiles" ("Path");
CREATE INDEX "IX_CatalogueFiles_SetId_State" ON "CatalogueFiles" ("SetId", "State");
CREATE INDEX "IX_CatalogueFiles_State" ON "CatalogueFiles" ("State");
CREATE INDEX "IX_CatalogueFiles_TitleId" ON "CatalogueFiles" ("TitleId");
CREATE INDEX "IX_NoteRow_PersonId_At" ON "NoteRow" ("PersonId", "At");
CREATE INDEX "IX_PasswordReset_PersonId" ON "PasswordReset" ("PersonId");
CREATE UNIQUE INDEX "IX_PasswordReset_SecretHash" ON "PasswordReset" ("SecretHash");
CREATE INDEX "IX_Sessions_PersonId" ON "Sessions" ("PersonId");
CREATE UNIQUE INDEX "IX_Sessions_TokenHash" ON "Sessions" ("TokenHash");
CREATE INDEX "IX_RequestAskers_PersonId" ON "RequestAskers" ("PersonId");
CREATE INDEX "IX_RequestFetches_DownloadId" ON "RequestFetches" ("DownloadId");
CREATE INDEX "IX_RequestFetches_RequestId" ON "RequestFetches" ("RequestId");
CREATE INDEX "IX_RequestQuestions_RequestId" ON "RequestQuestions" ("RequestId");
CREATE INDEX "IX_RequestSteps_RequestId" ON "RequestSteps" ("RequestId");
PRAGMA user_version=0;
