# woofx3 desktop changelog

## [0.51.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.50.0...woofx3-v0.51.0) (2026-12-29)

### Features

* **account:** offer extra awake hours at any time ([c453d45](https://github.com/wolfymaster/woofx3-ui/commit/c453d455e5965bceb90c4bfbf1c846b74280bd60))
* **account:** show hour packs and modules in payment history ([8f086d8](https://github.com/wolfymaster/woofx3-ui/commit/8f086d80069a47e347ab1637a931ba049617a584))
* **alerts:** put the new Alerts page behind a feature flag ([27103d2](https://github.com/wolfymaster/woofx3-ui/commit/27103d2c6d6aaa94384602789531afd2e9afddf4))
* **billing:** manage email, card and cancellation in the account pages ([f66f481](https://github.com/wolfymaster/woofx3-ui/commit/f66f48156949603510498c87fffccc8a140b92ea))
* **commands:** show and save command names in lowercase ([11b005c](https://github.com/wolfymaster/woofx3-ui/commit/11b005cfb0b412939056a24fd5f206f4e6ae9500))
* **modules:** ask what to do when a module's command name is taken ([a27f47e](https://github.com/wolfymaster/woofx3-ui/commit/a27f47eb337f6325d705cdf545a4e2d89ce6a1bb))
* **modules:** choose what a taken command does from one segmented bar ([bc34a43](https://github.com/wolfymaster/woofx3-ui/commit/bc34a4302b9d1fb5f418cd8fe24f9b3b9a027f8d))

### Bug Fixes

* **account:** apply the promotion code on Enter instead of paying ([a182a58](https://github.com/wolfymaster/woofx3-ui/commit/a182a583b6ba95c70ec8d880347ad08707209aac))
* **account:** say that extra hours were bought, not a plan ([258f962](https://github.com/wolfymaster/woofx3-ui/commit/258f962ac7426b471e535a468fd7efa4fb4ebeea))
* **billing:** refresh invoices after a new card ([94e1e47](https://github.com/wolfymaster/woofx3-ui/commit/94e1e470c8ba27cb2355ea045817fd410c91fe44))
* **checkout:** say when a checkout has ended and offer a new one ([543a001](https://github.com/wolfymaster/woofx3-ui/commit/543a0019055d5005c271fba3ded4bef5bda6a410))
* **checkout:** say when a payment on another site did not go through ([ea4d866](https://github.com/wolfymaster/woofx3-ui/commit/ea4d8662aef622072f1a6346622a5426fff54574))
* **desktop:** bundle engine v0.101.0 ([3a5d76b](https://github.com/wolfymaster/woofx3-ui/commit/3a5d76bcf9ae4a57e7e0812180db59b484f35dde))
* **modules:** clear everything a module added from the uninstall dialog ([db37c48](https://github.com/wolfymaster/woofx3-ui/commit/db37c487f7535b77f1e80307f279e6786f61e778))

## [0.50.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.49.1...woofx3-v0.50.0) (2026-12-27)

### Features

* **recaps:** let the streamer count free trials as subs ([45d08a6](https://github.com/wolfymaster/woofx3-ui/commit/45d08a6e5ffd1d04434099ba83ea335a0be9e207))

## [0.49.1](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.49.0...woofx3-v0.49.1) (2026-12-27)

### Bug Fixes

* **timers:** show every timer change at once, not only the first ([26c3261](https://github.com/wolfymaster/woofx3-ui/commit/26c3261cfd4971bc3a7af7332022a8282e258977))

## [0.49.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.48.1...woofx3-v0.49.0) (2026-12-25)

### Features

* **alerts:** list any-platform triggers under Any Platform ([68eafe2](https://github.com/wolfymaster/woofx3-ui/commit/68eafe28e5cd4d6a1e024a38a8c405a7e8c6c91a))
* **billing:** show a banner before a free plan ends ([4fec38d](https://github.com/wolfymaster/woofx3-ui/commit/4fec38d3a5135cf3c884d4f591872b28c6b8e95d))
* **billing:** take payments on our own checkout page ([61978da](https://github.com/wolfymaster/woofx3-ui/commit/61978da0feda18225e3657e3850a80f721a5a42a))
* **seeds:** play the default sub alerts from subscription.received ([cfc1b42](https://github.com/wolfymaster/woofx3-ui/commit/cfc1b42545ab17c4235bd9e309c5bfba9c57fed4))
* **ui:** open viewer details inside the event feed ([cb33f36](https://github.com/wolfymaster/woofx3-ui/commit/cb33f369a759e8b1d7a64a8026687cde1822774c))
* **web:** record sign-up and checkout in PostHog after consent ([81c7bb0](https://github.com/wolfymaster/woofx3-ui/commit/81c7bb035c46d04517c97ad28ea6dac2d5337791))
* **web:** report errors, traces and logs to Sentry ([8231320](https://github.com/wolfymaster/woofx3-ui/commit/82313208ae288ed292aa55ba39e63883b93d67d9))

### Bug Fixes

* **account-portal:** keep the page from scrolling behind its content ([7b6bac8](https://github.com/wolfymaster/woofx3-ui/commit/7b6bac88a8bb41d2d684b95390997feb3508e332))
* **alerts:** simulate test events of any-platform triggers ([f7283fc](https://github.com/wolfymaster/woofx3-ui/commit/f7283fcda5edaf987d2b3a545ae81648921495c9))
* **billing:** stop calling stream stats history coming soon ([b0be9b6](https://github.com/wolfymaster/woofx3-ui/commit/b0be9b616fe822cd7634998c38e9cb8ff32112a5))
* **checkout:** say payment method where more than cards are offered ([f5c2085](https://github.com/wolfymaster/woofx3-ui/commit/f5c208558e6f567b60f26acd247010f573dc5843))
* **checkout:** show the card fields in the app's own font ([df75d88](https://github.com/wolfymaster/woofx3-ui/commit/df75d88f35c1e2cb42255a779bb1ac35b151440b))
* **checkout:** stop a phone number being needed to pay or save a card ([e8432a1](https://github.com/wolfymaster/woofx3-ui/commit/e8432a15fefa3e1cea082054ae31bd22279f3f88))
* **dashboard:** show the engine's stream totals in Stream Stats ([d2bc6b2](https://github.com/wolfymaster/woofx3-ui/commit/d2bc6b2e8b6e30eded3bd73f65b418aa7a5c273f))
* **desktop:** bundle engine v0.100.0 ([3d60009](https://github.com/wolfymaster/woofx3-ui/commit/3d60009f3f6ad0b575d260f7f625828158c5b4ae))

## [0.48.1](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.48.0...woofx3-v0.48.1) (2026-12-22)

### Bug Fixes

* **auth:** offer email sign-up only to invitees and sponsors ([dae0d3f](https://github.com/wolfymaster/woofx3-ui/commit/dae0d3f8ec132e9616226c520bf8fe89bb44be11))
* **auth:** return Twitch flows to the app they started on ([e7add66](https://github.com/wolfymaster/woofx3-ui/commit/e7add66e591b0ab748735972bdfc477f5e2e0fcb))
* **copy:** call the engine woofx3, and add-ons modules, in user-facing text ([6f9fed7](https://github.com/wolfymaster/woofx3-ui/commit/6f9fed7f60d0cea1d744c977f8b550279db90689))
* **desktop:** bundle engine v0.98.2 ([0344d22](https://github.com/wolfymaster/woofx3-ui/commit/0344d22d71a67fbbea2baeb4bc235296981499a7))
* **modules:** remove a chat command's use of a module through the command ([2ff0b5b](https://github.com/wolfymaster/woofx3-ui/commit/2ff0b5b10ef2b63e0e62c619923b77d54d3db14b))
* **modules:** remove a module's step from a command through the command ([3aead0a](https://github.com/wolfymaster/woofx3-ui/commit/3aead0a074147c1375b67e6cc587af4045de994f))
* **plans:** let an exempt organization choose a paid plan ([02e8642](https://github.com/wolfymaster/woofx3-ui/commit/02e86421d7f90d217bc10069c73b6aba711950a6))
* **portal:** hide the next bill and price once a plan has lapsed ([5d42d9d](https://github.com/wolfymaster/woofx3-ui/commit/5d42d9d98ec65f96f18bf2d1167c44a324490bd8))
* **portal:** open personal-only pages in the personal scope ([473a87c](https://github.com/wolfymaster/woofx3-ui/commit/473a87c596a374d94a10094acb5c134be49e8550))
* **ui:** keep the engine name limit in shared ([e629404](https://github.com/wolfymaster/woofx3-ui/commit/e629404b4efc78b35a6fb5d8d063f3dd762a5451))
* **ui:** stop the engine page loading a Convex function module ([67d7187](https://github.com/wolfymaster/woofx3-ui/commit/67d71875bd589a9c5c8dc9b78e9414c30f447914))

## [0.48.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.47.0...woofx3-v0.48.0) (2026-12-21)

### Features

* **email:** mail team invitations and password change notices ([342bb89](https://github.com/wolfymaster/woofx3-ui/commit/342bb896fdb473325b11dd408bb7e7a42b318bfb))
* **portal:** show when an engine sleeps on its own and offer to extend it ([dfea9b7](https://github.com/wolfymaster/woofx3-ui/commit/dfea9b79a36526c41fba2f68fa43bda7d0fe8f8a))

### Bug Fixes

* **commands:** refuse a command word another command already uses ([d242ebb](https://github.com/wolfymaster/woofx3-ui/commit/d242ebb16012b7043cfc3e48f60ae3b156ff43b0))
* **flow:** block saving a step with an empty required setting ([3b7d28d](https://github.com/wolfymaster/woofx3-ui/commit/3b7d28d3e9ae55b279118c38c8a2676991576e2a))
* **logs:** retry first-load requests and hide raw errors behind a toggle ([465fa4b](https://github.com/wolfymaster/woofx3-ui/commit/465fa4b78e5b467250de4bc29e0599cc24779ffc))
* **media:** accept only images, sounds and videos ([1f90679](https://github.com/wolfymaster/woofx3-ui/commit/1f90679d841e270d1239d7d441af6acc4d5c7101))
* **modules:** say why a chosen file can't be uploaded as a module ([fe04bcf](https://github.com/wolfymaster/woofx3-ui/commit/fe04bcfda52c86df62a28126a2f2f62b54bc24e2))
* **resources:** refuse schedule settings outside the manifest's bounds ([736dff7](https://github.com/wolfymaster/woofx3-ui/commit/736dff7debf9c1d8727254f840ac044b634a8202))
* **scenes:** let Discard and Publish wrap at phone width ([3c70499](https://github.com/wolfymaster/woofx3-ui/commit/3c7049938fd48a2ede117a104a4f22273c92226e))
* **scenes:** make the scene editor usable at phone width ([f1c152b](https://github.com/wolfymaster/woofx3-ui/commit/f1c152b9e7367f7c9464015dab18f0fe07829462))
* **scenes:** say so when the editor can't reach the woofx3 ([8b3580c](https://github.com/wolfymaster/woofx3-ui/commit/8b3580c9ac83d363afe4d05c71f80da703b6cb30))
* **storage:** bound the largest upload setting ([7c4a970](https://github.com/wolfymaster/woofx3-ui/commit/7c4a970f4e3e8883c621a796a2595ef1d481b05a))
* **user-page:** explain that the page address is the woofx3's name ([d79f3fb](https://github.com/wolfymaster/woofx3-ui/commit/d79f3fbe2c48e179be1a9c12f2dbcea8184f4944))
* **workflows:** keep Enabled and the row actions on screen at phone width ([2920797](https://github.com/wolfymaster/woofx3-ui/commit/292079767770963df7f9b849791ac07bb5965841))
* **workflows:** tighten phone-width cell padding so the row actions fit ([2337008](https://github.com/wolfymaster/woofx3-ui/commit/23370081a51b8ecbd92d47e1cf9eea5f65ea62ec))

## [0.47.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.46.0...woofx3-v0.47.0) (2026-12-21)

### Features

* **billing:** show a bank payment in flight and a lapsed plan ([cce8831](https://github.com/wolfymaster/woofx3-ui/commit/cce883196f215f88893b0236f59cf5c6acc8303f))

### Bug Fixes

* **setup:** ask for the overlay link again while the engine wakes, and log the failures ([2363be9](https://github.com/wolfymaster/woofx3-ui/commit/2363be9d578b512c649463fd379a82f0fb45a6b1))

## [0.46.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.45.0...woofx3-v0.46.0) (2026-12-17)

### Features

* **desktop:** disconnect the engine from the status bar ([18b5ded](https://github.com/wolfymaster/woofx3-ui/commit/18b5ded252667997c6aec0055705aedea95a404f))
* **desktop:** let the host forget its chosen mode ([ea08455](https://github.com/wolfymaster/woofx3-ui/commit/ea0845517793022448c18114b32d06d62e415d0f))

### Bug Fixes

* **events:** hand the feed's viewer lookup the wire platform, not the origin label ([48b22a5](https://github.com/wolfymaster/woofx3-ui/commit/48b22a532c4de4500c8eba43cc40f829ab46820e))
* **events:** read a built-in type's platform from the rules when the origin names none ([245dcce](https://github.com/wolfymaster/woofx3-ui/commit/245dcced737f71a8f7f8034fabb301a4a2aebf25))

## [0.45.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.44.0...woofx3-v0.45.0) (2026-12-17)

### Features

* **events:** link the viewer on any event whose payload names one ([2741123](https://github.com/wolfymaster/woofx3-ui/commit/274112322db765e2633315973213e6b5a08c789e))

## [0.44.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.43.0...woofx3-v0.44.0) (2026-12-17)

### Features

* **engine:** add a registration token to the admin and account engine pages ([03604ce](https://github.com/wolfymaster/woofx3-ui/commit/03604ce44b8e3bc87ef09a795103bc1c54970231))
* **events:** link the viewer's name inline in the event feed ([9f65821](https://github.com/wolfymaster/woofx3-ui/commit/9f65821225701e13ddfeb0215df92c57ff1f5f78))
* **onboarding:** accept a registration token for an engine you run ([dbc8b6b](https://github.com/wolfymaster/woofx3-ui/commit/dbc8b6bb7869ecde9356f001d4a900ca1c8aa55b))

### Bug Fixes

* **events:** mount the viewer popover inside the engine scope ([3b6210b](https://github.com/wolfymaster/woofx3-ui/commit/3b6210b8c60b8087429ec9a16387dc411860c273))

### Reverts

* **onboarding:** take the registration token off the onboarding form ([e33941e](https://github.com/wolfymaster/woofx3-ui/commit/e33941ed7d05880d13a8531eeb725d0228e276fb))

## [0.43.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.42.0...woofx3-v0.43.0) (2026-12-17)

### Features

* **client:** forgot-password page ([e7f66cb](https://github.com/wolfymaster/woofx3-ui/commit/e7f66cbd02a2cd25322c2751f1a43ce54c772d51))
* **desktop:** let a developer follow betas with WOOFX3_UPDATE_CHANNEL ([1e4a017](https://github.com/wolfymaster/woofx3-ui/commit/1e4a017a07a86552b180b7234f29684bfb164775))
* **events:** clip long event details and expand rows in place ([4c9db62](https://github.com/wolfymaster/woofx3-ui/commit/4c9db62debade80e2a02c1b17a7d55c2911f5bcb))

### Bug Fixes

* **desktop:** bundle engine v0.94.0 ([3834f5e](https://github.com/wolfymaster/woofx3-ui/commit/3834f5ecf7162428936ee45473e2a746ceff5855))
* **desktop:** bundle engine v0.95.0 ([d3e83b5](https://github.com/wolfymaster/woofx3-ui/commit/d3e83b5fa05abca19669373f96fd47f136c28d6f))
* **desktop:** bundle engine v0.96.1 ([e620d62](https://github.com/wolfymaster/woofx3-ui/commit/e620d62ce733f2bf87098da776a3833568725baf))
* **desktop:** depend on url for the beta feed, format ([1e4d3fa](https://github.com/wolfymaster/woofx3-ui/commit/1e4d3faae0a6d82fa915e3f9170836d48252cb11))
* **workflows:** a trailing wildcard in a wait event matches one segment ([27fa470](https://github.com/wolfymaster/woofx3-ui/commit/27fa47054fe9a0b7c081d014bb1cc8dd2dbc877d))

## [0.42.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.41.0...woofx3-v0.42.0) (2026-12-13)

### Features

* **convex:** serve access facts with the caller's role on hosted engines ([a5fa86b](https://github.com/wolfymaster/woofx3-ui/commit/a5fa86bb70a5ec1189e56f87c03b281af3f74691))
* **engine:** carry account age and bio on a Twitch viewer lookup ([f21461a](https://github.com/wolfymaster/woofx3-ui/commit/f21461a1622dac61af85c39255732df989b4c0e4))
* **engine:** resolve action access from one cached facts bundle ([8706612](https://github.com/wolfymaster/woofx3-ui/commit/8706612d02aba3dc30df7f2be7113a7df41f8687))
* **events:** open a viewer popover from the event feed ([6506fd3](https://github.com/wolfymaster/woofx3-ui/commit/6506fd36920be84bb8ab3b3d81477f3022284e09))
* **events:** read the viewer behind an event from the event rules ([8b3713e](https://github.com/wolfymaster/woofx3-ui/commit/8b3713ea07cb3f939931e3f2a096e6407610c625))
* **lib:** describe how old an account is ([f2e7842](https://github.com/wolfymaster/woofx3-ui/commit/f2e7842df5a86f97bf1d7bd15ea392b81c0d4351))
* **moderation:** gate the Moderation widget on the shared access facts ([f8e3027](https://github.com/wolfymaster/woofx3-ui/commit/f8e302777a26c4ed0594b6707cc76a3b13ebe9fb))
* **widgets:** gate announce, pin, stream info and ad breaks on the access facts ([6f77920](https://github.com/wolfymaster/woofx3-ui/commit/6f779203cbee3e7d056a81a479b44bd68b2868e5))

### Bug Fixes

* **events:** keep TanStack Query in the direct adapter and fetch the rules in every dashboard build ([b7c5d78](https://github.com/wolfymaster/woofx3-ui/commit/b7c5d78ae1f2a83cb6fd9be47e0b45e0c74d1052))
* **events:** mount the viewer popover in the desktop local shell ([93e3c1d](https://github.com/wolfymaster/woofx3-ui/commit/93e3c1dc500742cbbcd8f9801eed9e98fc157e99))
* **events:** type the profile state so its data narrows ([ff59e2b](https://github.com/wolfymaster/woofx3-ui/commit/ff59e2b3aa8d764f6482842cbb854ddbc71d4f01))

## [0.41.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.40.0...woofx3-v0.41.0) (2026-12-13)

### Features

* **desktop:** show the app's own version in the status bar ([4082209](https://github.com/wolfymaster/woofx3-ui/commit/4082209ca5481921f9abc999bb917d27e4594e50))

## [0.40.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.39.0...woofx3-v0.40.0) (2026-12-13)

### Features

* **account:** tell an exempt organization until when it is free ([33adff4](https://github.com/wolfymaster/woofx3-ui/commit/33adff4b116a5460c18a38e4a93e693229ff2fba))
* **billing:** offer Basic in the plan chooser and on the Plans page ([11383c1](https://github.com/wolfymaster/woofx3-ui/commit/11383c149631dbb916675bae01d23559d568a2ae))
* **billing:** offer free Basic with a Twitch subscription to Basic orgs only ([59a2218](https://github.com/wolfymaster/woofx3-ui/commit/59a221851b56cc4043890a90accc1dedbe1087e9))
* **engine:** asleep screen with wake button in place of a dead dashboard ([4ae9123](https://github.com/wolfymaster/woofx3-ui/commit/4ae9123e2ad69f5f4e7e5414b6302ac2987da0e5))
* **ui:** subscription wording for the wake refusal and an ended complimentary plan ([9f4f1b4](https://github.com/wolfymaster/woofx3-ui/commit/9f4f1b435278bff316a448ca00ccdfcaae76bae5))
* **usage:** banners at 80, 90 and 100 percent of awake hours ([030375e](https://github.com/wolfymaster/woofx3-ui/commit/030375e03a348ae6837d0dafd336425f2b59fb12))

### Bug Fixes

* **account:** keep the org switcher clear of the back link on phones ([6529db7](https://github.com/wolfymaster/woofx3-ui/commit/6529db7315b120f9837b98e7231f03e8f204c877))
* **account:** show Setting up and a storage error state on an engine that never connected ([da07a15](https://github.com/wolfymaster/woofx3-ui/commit/da07a15a8d9272a03c0f7b724f7591a2cceb3ad5))
* **awake-hours:** share one bounded-age poll between consumers of the meter ([ef9a3cd](https://github.com/wolfymaster/woofx3-ui/commit/ef9a3cd8805bd559f14f30f98cbc015874a3ec85))
* **awake-hours:** show time left in hours and minutes without rounding up ([6920556](https://github.com/wolfymaster/woofx3-ui/commit/692055690d6f89f69e7494a1592fae706943b283))
* **billing:** offer the Twitch waiver to an organization with no plan yet ([42b4d6b](https://github.com/wolfymaster/woofx3-ui/commit/42b4d6b8fe89d1708bcbcb2fcc11564240e04d35))
* **billing:** say a Basic trial's Basic button starts paying now ([5a25453](https://github.com/wolfymaster/woofx3-ui/commit/5a25453f7daec5c8cdf30068cdf3e02c8965473f))
* **billing:** stop promising Pro features that do not exist yet ([19630ec](https://github.com/wolfymaster/woofx3-ui/commit/19630ec1d039e91887ac710114e31823e1946503))
* **billing:** stop the billing banner flashing on each minute tick ([e6c8fd9](https://github.com/wolfymaster/woofx3-ui/commit/e6c8fd90eff5763921420dcba774aa00da0233b4))
* **copy:** say Basic trial and woofx3 in trial and sleeping-state copy ([fe6cd6e](https://github.com/wolfymaster/woofx3-ui/commit/fe6cd6e74ed00b454dd74ac70c88236d852b27c2))
* **engine:** limits panel waits for an asleep woofx3 instead of failing ([97ac90c](https://github.com/wolfymaster/woofx3-ui/commit/97ac90c13449212f1255621c13553df3139b31fa))
* **modules:** cap the size of an uploaded module archive ([5d54866](https://github.com/wolfymaster/woofx3-ui/commit/5d54866af54b1c35029de2bf8974745bf9d6043b))
* **plans:** plain limit messages with a See plans link, renewal check in Twitch offer ([838ef11](https://github.com/wolfymaster/woofx3-ui/commit/838ef114ef5ab097ecc45d0d271d6c90aa88d071))
* **ui:** keep the asleep gate test free of module mocks ([34f21bc](https://github.com/wolfymaster/woofx3-ui/commit/34f21bc72130e2458c11ca93423d96dda23a1f5d))
* **ui:** repair merged awake-hours test file ([2ba41c6](https://github.com/wolfymaster/woofx3-ui/commit/2ba41c619a4b007dc030717ca176c17e0aedbdea))
* **ui:** show awake hours used in hours and minutes ([0fee4d0](https://github.com/wolfymaster/woofx3-ui/commit/0fee4d0138c8e9740d640951b8fc2cac8c0637f0))
* **ui:** show out-of-hours message on the asleep gate and hide wake ([4fe0729](https://github.com/wolfymaster/woofx3-ui/commit/4fe072915ff14a2e7656dcf6de5a53eb4821a1f6))

## [0.39.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.38.0...woofx3-v0.39.0) (2026-12-09)

### Features

* **timers:** show a timer change at once instead of waiting for the engine's value ([d91e90e](https://github.com/wolfymaster/woofx3-ui/commit/d91e90ec85e620055abc1db5c18490b08c63c7ed))

## [0.38.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.37.0...woofx3-v0.38.0) (2026-12-09)

### Features

* **timers:** accept s, m, h and d suffixes and h:mm when setting a time ([7785a18](https://github.com/wolfymaster/woofx3-ui/commit/7785a18768aba9a8cd62de2d11174d1b9c78ca8d))
* **timers:** add or remove time with a leading + or - in the time box ([aac360d](https://github.com/wolfymaster/woofx3-ui/commit/aac360d4f133a92fc0b05583e5963ca42b7033dc))

### Bug Fixes

* **desktop:** never let the pin sync move the bundled engine back ([eebd319](https://github.com/wolfymaster/woofx3-ui/commit/eebd319b13cbaac6a9e262641a1f2b91081f5798))

## [0.37.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.36.0...woofx3-v0.37.0) (2026-12-06)

### Features

* **companion:** bundle engine v0.92.0 and its woofx3.* executables ([1d93ef1](https://github.com/wolfymaster/woofx3-ui/commit/1d93ef1bd5818a088790cdaa3c77626062485fa8))

## [0.36.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.35.0...woofx3-v0.36.0) (2026-12-06)

### Features

* **companion:** model the local engine boot as a state machine ([73d60d3](https://github.com/wolfymaster/woofx3-ui/commit/73d60d32ba0387130caec269e28693cd55b8d8d1))
* **companion:** parse the engine's port conflict status events ([8bd7f2b](https://github.com/wolfymaster/woofx3-ui/commit/8bd7f2bd573a82455091c60c575a9503cea2ae07))
* **companion:** reach the engine's api on the port it reports ([92ef53c](https://github.com/wolfymaster/woofx3-ui/commit/92ef53cb3782aca5b3a2dcf9304949ac0d12484d))
* **companion:** write engine commands to the orchestrator's stdin ([081dd8a](https://github.com/wolfymaster/woofx3-ui/commit/081dd8ac798c1f079c28c059a38a57cc30de3e16))
* **desktop:** run the engine boot beside the sidecar ([47a9b62](https://github.com/wolfymaster/woofx3-ui/commit/47a9b624ce0668a24503bea54da669abd465602a))
* **desktop:** show the engine boot's screens until the app can open ([617b6f9](https://github.com/wolfymaster/woofx3-ui/commit/617b6f969699fd515571635f5212273500317120))
* **desktop:** wire the engine boot's choices to the window ([20946f0](https://github.com/wolfymaster/woofx3-ui/commit/20946f0cb61b587fe5a38862459831676392a426))

### Bug Fixes

* **companion:** read dynamic and unknown port sources and ports ([cabf30f](https://github.com/wolfymaster/woofx3-ui/commit/cabf30f4f8ab2758c97b888bbb586f65b7c76595))
* **desktop:** bundle engine v0.90.2 ([0e1d895](https://github.com/wolfymaster/woofx3-ui/commit/0e1d895f1de00dcdf832046d4f9b0708d1e04a50))
* **desktop:** stop the debug snapshot waiting on its own lock ([82e6c1c](https://github.com/wolfymaster/woofx3-ui/commit/82e6c1c6ddf1491f7f6a23728bf3915347e40113))
* **ui:** offer a select field's pinned options beside the ones a worker lists ([b358d60](https://github.com/wolfymaster/woofx3-ui/commit/b358d60950323123698ce2824db071a41e75284d))

## [0.35.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.34.0...woofx3-v0.35.0) (2026-12-04)

### Features

* **desktop:** add the debug_snapshot host command ([b465614](https://github.com/wolfymaster/woofx3-ui/commit/b4656143516a80b6916ea9224921d019453a84a2))
* **desktop:** collect a debug snapshot of the engine, its readiness and its logs ([df41f4f](https://github.com/wolfymaster/woofx3-ui/commit/df41f4fec2e4a8c49ea6adb040c59e514e488d0d))
* **desktop:** open a developer overlay with Escape pressed seven times ([6d55190](https://github.com/wolfymaster/woofx3-ui/commit/6d55190dc3a03f2cdf65a7afa6c6dff19510d3a5))
* **desktop:** put the starting screen on the sign-in background ([97d44cb](https://github.com/wolfymaster/woofx3-ui/commit/97d44cbf30b46f1aab5b17bf4a85dd5bdb77f85c))

## [0.34.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.33.0...woofx3-v0.34.0) (2026-12-04)

### Features

* **desktop:** report update downloads and the install hand-over, and install quietly ([a14eaa1](https://github.com/wolfymaster/woofx3-ui/commit/a14eaa167fa2d243afc006cb77d363454c02a209))
* **desktop:** show update downloads and the install in the app ([7e98f76](https://github.com/wolfymaster/woofx3-ui/commit/7e98f7630fa969054e0c5acf46ea8a0bfc5ee1cf))
* **desktop:** use the website's wolf as the app icon ([7988c3e](https://github.com/wolfymaster/woofx3-ui/commit/7988c3e5c74a12d42aa4890a5fa924c7e16e93a2))

## [0.33.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.32.0...woofx3-v0.33.0) (2026-12-04)

### Features

* **desktop:** report startup progress from the host ([cc62d3d](https://github.com/wolfymaster/woofx3-ui/commit/cc62d3dc61541dbb2017b9e584621c367271c5d2))
* **desktop:** show startup progress and problems in plain words ([bfbac7c](https://github.com/wolfymaster/woofx3-ui/commit/bfbac7cd422d1f55d2325695d1112f8bb2dda66e))

### Bug Fixes

* **desktop:** bundle engine v0.88.0 ([558c0eb](https://github.com/wolfymaster/woofx3-ui/commit/558c0eb3098fbcbf5ddc4b789a95276a8bc1b1db))

## [0.32.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.31.0...woofx3-v0.32.0) (2026-12-04)

### Features

* **awake-hours:** show the engine's power state with wake and sleep buttons ([07bb8c6](https://github.com/wolfymaster/woofx3-ui/commit/07bb8c68a50047c791a48b47d2d5351ecba22956))
* **billing:** add the Basic plan tier ([0272734](https://github.com/wolfymaster/woofx3-ui/commit/02727349ed16d9ed5cef380a9ff622782ee9ced1))
* **billing:** buy a 50-hour pack from the awake-hours card ([2669bbe](https://github.com/wolfymaster/woofx3-ui/commit/2669bbe79cd866d789dd2128c8e095ef8dbdf1d1))
* **billing:** connect Twitch to waive the Basic plan for subscribers ([c77c40c](https://github.com/wolfymaster/woofx3-ui/commit/c77c40cc659295809cf5613b9bca7dea0fc0b812))
* **events:** label feed rows by platform, else module name ([511fcf9](https://github.com/wolfymaster/woofx3-ui/commit/511fcf9664d62ad261ef83b4229ccbac109ee48a))
* **marketplace:** browse and acquire by the engine's release ([1f521a9](https://github.com/wolfymaster/woofx3-ui/commit/1f521a9d3fb06d2a7dfe90e5338483b17ddb2baa))
* **sleeping:** awake-hours meter on the engine page for Basic accounts ([a81d8a3](https://github.com/wolfymaster/woofx3-ui/commit/a81d8a3e94dc6c1387af14f760e1717617cf2c86))

### Bug Fixes

* **events:** type frame origin fields locally so CI types need not match ([5a7c52a](https://github.com/wolfymaster/woofx3-ui/commit/5a7c52ab110599b7c336c2241420e13c8df705ef))

## [0.31.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.30.0...woofx3-v0.31.0) (2026-12-03)

### Features

* **ci:** follow the offered engine release when bundling ([daaf463](https://github.com/wolfymaster/woofx3-ui/commit/daaf4636da441e3f5fdd7100cc07d0b5f1230cc4))

## [0.30.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.29.0...woofx3-v0.30.0) (2026-12-02)

### Features

* **client:** read and write canonical event names ([0f52351](https://github.com/wolfymaster/woofx3-ui/commit/0f5235167b6d102c950d2d0c0e718c542ce0f836))
* **seeds:** author seeds and starter packs in canonical event names ([9ada3b0](https://github.com/wolfymaster/woofx3-ui/commit/9ada3b0a6c3950f3d521b3b52f9858cf04d1ae81))
* **setup-import:** emit canonical event names from the Firebot and Streamer.bot maps ([365b485](https://github.com/wolfymaster/woofx3-ui/commit/365b4859d81e51a9cf13c2ecf65294bb74c5e2e8))

### Bug Fixes

* **engine:** invalidate the capabilities read on engine.capabilities.reported ([3952977](https://github.com/wolfymaster/woofx3-ui/commit/39529777e22d7b5419310bb95af6b4199fe11695))

## [0.29.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.28.0...woofx3-v0.29.0) (2026-11-25)

### Features

* **local-mode:** import Firebot and Streamer.bot setups without an account ([9d07cd7](https://github.com/wolfymaster/woofx3-ui/commit/9d07cd71ea95ea121bef7bcfb7f60dc4ac3a8173))
* **local-mode:** serve the Storage and Backup admin pages ([434f53f](https://github.com/wolfymaster/woofx3-ui/commit/434f53ffdfca7fbb1b5830d221b1b3011b9cb91e))

### Bug Fixes

* **logs:** live tail retries with backoff and drops malformed frames ([abdde67](https://github.com/wolfymaster/woofx3-ui/commit/abdde67e93b89dd0556e2fda0378a53c0926eab4))

## [0.28.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.27.0...woofx3-v0.28.0) (2026-11-25)

### Features

* **logs:** a log explorer on Help -> Logs ([a2ba158](https://github.com/wolfymaster/woofx3-ui/commit/a2ba158c220f39745ec18af55cc8aa65bf94e703))
* **logs:** LogsGateway for the direct and hosted runtimes ([7fe8bb1](https://github.com/wolfymaster/woofx3-ui/commit/7fe8bb11b3c5386ef5c2da40d13b2b40dd78df57))

### Bug Fixes

* **logs:** keep the hosted request functions stable across renders ([5673b11](https://github.com/wolfymaster/woofx3-ui/commit/5673b119fa183c681d7afab814060e4d8e1f2285))

## [0.27.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.26.0...woofx3-v0.27.0) (2026-11-24)

### Features

* **engine:** stream events reach the dashboard through Convex ([56140ca](https://github.com/wolfymaster/woofx3-ui/commit/56140cae40f4317dc97eb08f46db28d2623cace1))

### Bug Fixes

* **alerts:** remove obsolete System group ([cf79c8c](https://github.com/wolfymaster/woofx3-ui/commit/cf79c8c9f73cf7694696f42096d7dcbf959f85d9))
* **desktop:** allow local engine images and media in the CSP ([d365c41](https://github.com/wolfymaster/woofx3-ui/commit/d365c41a8235676878d5f788bd9f6c82e3d41f01))
* **desktop:** match nav entries against parameterised local routes ([63234bc](https://github.com/wolfymaster/woofx3-ui/commit/63234bc11ece9333878bae51ff9ee48d318ceaba))
* **engine:** a stream-event subscription refuses before it watches ([23f043c](https://github.com/wolfymaster/woofx3-ui/commit/23f043cbe3a977e5abe4d04544bf0a06834d144c))
* **instances:** a browser no longer receives the engine's credentials ([adfc891](https://github.com/wolfymaster/woofx3-ui/commit/adfc891f7c249e6bf23fb6e9d4308f62fd7cfadb))

## [0.26.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.25.0...woofx3-v0.26.0) (2026-11-23)

### Features

* **commands:** name the command and its inputs separately instead of typing {name} captures ([bf99afb](https://github.com/wolfymaster/woofx3-ui/commit/bf99afb8ea9a4723792c1aa1267edbc6e8ba7d36))
* **scenes:** Draft/Live selector with Discard and Publish in plain sight while drafting ([9c30c56](https://github.com/wolfymaster/woofx3-ui/commit/9c30c56222cb4fd8cb22c94cf2953d9e05e1a10c))
* **ui:** add shared SaveBar, TwitchConnectNotice and common copy constants ([1411b01](https://github.com/wolfymaster/woofx3-ui/commit/1411b013c8ee5658a1d86b46fe6fa97297894562))

### Bug Fixes

* **copy:** drop raw field ids from test-event form, say account on the team page ([8f054f9](https://github.com/wolfymaster/woofx3-ui/commit/8f054f99055c47bb5ffb23c0c4a5c4d47bdb0c8a))
* **copy:** drop remaining engine wording from recap, test-event, import and backup text ([037cc32](https://github.com/wolfymaster/woofx3-ui/commit/037cc320dbc18d00eca18cf4405ec850901b2b79))
* **copy:** drop remaining please, owner-or-admin and failed-to wording ([c797640](https://github.com/wolfymaster/woofx3-ui/commit/c797640bb7b0f7e3143987956cedd1f8f65e865b))
* **copy:** module page shows the readme, not the manifest description or id ([682ab21](https://github.com/wolfymaster/woofx3-ui/commit/682ab21fdf5d06b39d5c8e45158e107623129916))
* **copy:** new workflow page says Save and drops the repeated trigger sentence ([853d113](https://github.com/wolfymaster/woofx3-ui/commit/853d113cf997a70a32a3164188c27c18266f1344))
* **copy:** plain-language account, billing, feedback and admin text ([29ab3ca](https://github.com/wolfymaster/woofx3-ui/commit/29ab3ca0fccc314adb011cbe6b16758d3c0ee6c3))
* **copy:** plain-language alerts, scenes and test-event text ([06bf3ab](https://github.com/wolfymaster/woofx3-ui/commit/06bf3ab7f71e9f8bcb9322a0fcf7751e9acff1f5))
* **copy:** plain-language dashboard, layout, recap and moderation text ([e3c3d58](https://github.com/wolfymaster/woofx3-ui/commit/e3c3d58e0bf5aa0e0c173544017b7367b71b5486))
* **copy:** plain-language module, marketplace and user-page text ([9399b26](https://github.com/wolfymaster/woofx3-ui/commit/9399b26d72c4040d2a21e79c8479788e273f7315))
* **copy:** plain-language setup, onboarding, settings and desktop text ([9b592aa](https://github.com/wolfymaster/woofx3-ui/commit/9b592aae3f640d7ebcfda72a6e7175258bc65842))
* **copy:** plain-language workflow, command and resource text, with Save bars ([1546c47](https://github.com/wolfymaster/woofx3-ui/commit/1546c4778c4d3fc1db111ba46e7e4f799ac0c797))
* **copy:** say account instead of organization and module instead of add-on ([95a98eb](https://github.com/wolfymaster/woofx3-ui/commit/95a98ebaa1bcc3e1a62c60b9434fd265b74de013))
* **copy:** say owners and admins where both roles may act, owner only where only the owner may ([7c4f8f1](https://github.com/wolfymaster/woofx3-ui/commit/7c4f8f1115ccf62c5ed212e025cf6397ac71e123))
* **copy:** shared wording in lib helpers ([78e1f4e](https://github.com/wolfymaster/woofx3-ui/commit/78e1f4ebfd55dbdcdc83605e30342c081bc8de34))
* **copy:** warn when a command word has spaces, log swallowed errors, trim page intros that repeat ([983eec3](https://github.com/wolfymaster/woofx3-ui/commit/983eec3f6f217cd10e4b44403275be16fd7e4476))
* **scenes:** show which of Draft and Live is selected ([5ca15f7](https://github.com/wolfymaster/woofx3-ui/commit/5ca15f73982847c80d7b2a3972fc119ff79cf0a3))

## [0.25.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.24.0...woofx3-v0.25.0) (2026-11-23)

### Features

* **ui:** fold module details into Module Settings ([d506f01](https://github.com/wolfymaster/woofx3-ui/commit/d506f019863977375b69c61d6f692ad03363e9b4))
* **ui:** make the module details page the Module Settings page ([e187c36](https://github.com/wolfymaster/woofx3-ui/commit/e187c366d5dba04466fd7df00b5e815733f598b4))
* **ui:** open a module's full page inside Module Settings ([100d3de](https://github.com/wolfymaster/woofx3-ui/commit/100d3de2c32a2ac5766c8bc2dc5acb85a2a857c0))
* **ui:** split modules into Installed Modules and Module Settings ([65c9201](https://github.com/wolfymaster/woofx3-ui/commit/65c9201111338a7cbb7c50297c5c386a7eafc3c3))
* **ui:** use the module page's tab style on Module Settings ([e31a0a4](https://github.com/wolfymaster/woofx3-ui/commit/e31a0a48b98ebaaadc23a1d69dc9fe828dbf67b0))

### Bug Fixes

* **commands:** insert a chosen value at the cursor; call the command text 'Message text' ([209b64d](https://github.com/wolfymaster/woofx3-ui/commit/209b64d7663af301a6c4e370f747810db933caf0))
* **ui:** open every installed module on its Settings tab ([2c40a1d](https://github.com/wolfymaster/woofx3-ui/commit/2c40a1d7e0cc8b13d57163b7a2cd2d37d26821d8))

## [0.24.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.23.0...woofx3-v0.24.0) (2026-11-22)

### Features

* **commands:** add helpers for a command's schedule ([b3f64db](https://github.com/wolfymaster/woofx3-ui/commit/b3f64db4644592abf301aa83aafa82e25ed40508))
* **commands:** run a command on a schedule from its editor ([7f320f5](https://github.com/wolfymaster/woofx3-ui/commit/7f320f5a18fb9e6f5cba02db02e3106d551cd1b3))

## [0.23.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.22.0...woofx3-v0.23.0) (2026-11-22)

### Features

* **commands:** make the command field a multi-line text box ([ac0eedc](https://github.com/wolfymaster/woofx3-ui/commit/ac0eedcd2b6333150d70e3cc50e2484dedec8fe9))

### Bug Fixes

* **ops:** let a nullable enum in the spec admit null ([5fb1208](https://github.com/wolfymaster/woofx3-ui/commit/5fb120843af1d958721ab495759610d00dbc502d))

## [0.22.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.21.0...woofx3-v0.22.0) (2026-11-19)

### Features

* **desktop:** bundle engine v0.72.0 ([96fcb54](https://github.com/wolfymaster/woofx3-ui/commit/96fcb545cc0415e73798cd1bd1eecb23bc00f287))

### Bug Fixes

* **marketplace:** stop downloading archives before a listing is claimed ([9720a28](https://github.com/wolfymaster/woofx3-ui/commit/9720a287567efcd9304f22af03ea730f00477fd2))

## [0.21.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.20.0...woofx3-v0.21.0) (2026-11-19)

### Features

* **account:** change plan in place with a charge breakdown ([855d24c](https://github.com/wolfymaster/woofx3-ui/commit/855d24cf80649845d139f08f5f1fa938ea1817ea))
* **account:** engine access follows the selected organization ([6b0fc6b](https://github.com/wolfymaster/woofx3-ui/commit/6b0fc6b4ec51cc4df718fad6725fa136a18d0c8b))
* **account:** Engines page, engine dashboard and a docked Upgrade entry ([2208533](https://github.com/wolfymaster/woofx3-ui/commit/2208533943ae3a7e573a73a63f7fea26958d0f8c))
* **account:** fold People into the portal's Team page ([47ba2cb](https://github.com/wolfymaster/woofx3-ui/commit/47ba2cb13671cbcdd3c5b6deef63ec218cc14bb6))
* **account:** make the portal Overview a dashboard of engines and plan ([59ab396](https://github.com/wolfymaster/woofx3-ui/commit/59ab3961a78a32c459a20d7012c2ba555c64b8b0))
* **account:** organization Settings with General and Plans ([5bbf09e](https://github.com/wolfymaster/woofx3-ui/commit/5bbf09e8d75735fb12b4b2030f1db0e76a03b8e9))
* **account:** scale the engine dashboard's module list ([af068dd](https://github.com/wolfymaster/woofx3-ui/commit/af068dde2e8250ccaafc61cbdb9e4b9c8e0bf509))
* **account:** scope-aware nav, one Team page and an organization dashboard ([6866667](https://github.com/wolfymaster/woofx3-ui/commit/686666799586b81d82b37d52fb689bf6849f80c4))
* **account:** show connection health, last report and channel on engine cards ([e4b1d0e](https://github.com/wolfymaster/woofx3-ui/commit/e4b1d0e79b406afbc1aa6ddbb3a6edde1672cc0b))
* **account:** switch between Personal and organizations in the portal header ([3fc83f5](https://github.com/wolfymaster/woofx3-ui/commit/3fc83f5fe03c62355cbafc1474ad48f9c6c987de))
* **auth:** hide the sign-up visitor check unless it needs the visitor ([886ccd4](https://github.com/wolfymaster/woofx3-ui/commit/886ccd4e6ca26aa422d3e117d58fea5c98bae3dd))
* **onboarding:** choose a plan first on the web ([c2bd758](https://github.com/wolfymaster/woofx3-ui/commit/c2bd7587c6558902745bc30242b0623db27f5991))
* **onboarding:** show the web plan step on the sign-in background ([f858a1d](https://github.com/wolfymaster/woofx3-ui/commit/f858a1d41deb84e4d9625bbb31275980d7bd22e3))
* **sponsorship:** return sponsors to their own page after the provider ([7d5c790](https://github.com/wolfymaster/woofx3-ui/commit/7d5c790227f295cdfcaac675a54e73942497439e))
* **team:** add an organization member to an engine and list invitations org-wide ([cc6e894](https://github.com/wolfymaster/woofx3-ui/commit/cc6e89417526cddb9947397400f5eb4b9ac4a00c))

### Bug Fixes

* **account:** list every plan on Plans, also for self-hosted organizations ([006caf5](https://github.com/wolfymaster/woofx3-ui/commit/006caf5ca274a70ca64d6095073fe21ad310eb51))

## [0.20.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.19.0...woofx3-v0.20.0) (2026-11-19)

### Features

* **alerts:** sentence-first trigger editor with inline install recipes ([f180de8](https://github.com/wolfymaster/woofx3-ui/commit/f180de8db6b08e6222cfe4ad841f7b9da88034db))

## [0.19.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.18.0...woofx3-v0.19.0) (2026-11-19)

### Features

* **auth:** carry a referral link code through sign-up ([76e6004](https://github.com/wolfymaster/woofx3-ui/commit/76e6004bf671ba2987dbb05ecc8d5b0dca04eca8))
* **client:** ask for the emailed code on the invite page and in settings ([99449a5](https://github.com/wolfymaster/woofx3-ui/commit/99449a550aa72d1b306131de5daf55babba73feb))

## [0.18.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.17.0...woofx3-v0.18.0) (2026-11-18)

### Features

* **feature-flags:** manage flag definitions through the ops API ([858b2a4](https://github.com/wolfymaster/woofx3-ui/commit/858b2a452f6147494f237cf3c677d80d6b0f405d))

## [0.17.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.16.0...woofx3-v0.17.0) (2026-11-18)

### Features

* **scenes:** group the widget palette by purpose ([b0ef2ed](https://github.com/wolfymaster/woofx3-ui/commit/b0ef2eddfe5139e07c2001e5708033cde0a244ca))

## [0.16.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.15.0...woofx3-v0.16.0) (2026-11-17)

### Features

* **modules:** add a Modules group to the Stream sidebar ([532818d](https://github.com/wolfymaster/woofx3-ui/commit/532818d0e75f06a4bfa394458f12a60d0dae1327))
* **nav:** give Alert Groups its own Stream sidebar entry ([09e07b8](https://github.com/wolfymaster/woofx3-ui/commit/09e07b84fd3a1d53131f366d53bab64c3e71e886))
* **nav:** group the Stream sidebar by job ([5794587](https://github.com/wolfymaster/woofx3-ui/commit/5794587efcef3521b5e39903ebfebcf3ccddf98a))

### Bug Fixes

* **billing:** answer a suspended org's invite accept with a status ([72090c4](https://github.com/wolfymaster/woofx3-ui/commit/72090c45f8f6632efb45b51362c9a095976c3a06))
* **invitations:** take a new seat only on an inviter's spendSeat ([5e46a7d](https://github.com/wolfymaster/woofx3-ui/commit/5e46a7daa6ee5d07707ba17b24feefea0d562b94))
* **nav:** give Alert Groups an icon of its own ([88cd94c](https://github.com/wolfymaster/woofx3-ui/commit/88cd94c3938c1101952e7972a87ac0487933eae8))
* **nav:** show installed modules and Alert Groups in the Stream sidebar ([6bda7fe](https://github.com/wolfymaster/woofx3-ui/commit/6bda7fef68d59884ceb5c3faf3a4872debc07704))

## [0.15.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.14.0...woofx3-v0.15.0) (2026-11-17)

### Features

* **desktop:** show updates in a thin full-width bar above the header ([cb69682](https://github.com/wolfymaster/woofx3-ui/commit/cb696820bb74b6d8c8324a1c80a1e612e56b6e70))

### Bug Fixes

* **desktop:** use output for the update bar's live region ([3d5d333](https://github.com/wolfymaster/woofx3-ui/commit/3d5d3334891494cb11e8e3a6a7dca6e65865da0b))

## [0.14.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.13.0...woofx3-v0.14.0) (2026-11-17)

### Features

* **account:** move settings, team and admin into the account portal ([336ecf3](https://github.com/wolfymaster/woofx3-ui/commit/336ecf3c8671132ed355be43f82f0b872226f4d3))

## [0.13.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.12.0...woofx3-v0.13.0) (2026-11-17)

### Features

* **marketplace:** pin the marketplace spec and its type generator ([7c40482](https://github.com/wolfymaster/woofx3-ui/commit/7c4048216124224defffea5cb1e74175fb6e565e))
* **portal:** show plan prices and names from the plane ([babd039](https://github.com/wolfymaster/woofx3-ui/commit/babd039ea3ae6a484ed696af5d4d4a196dfd263e))

### Bug Fixes

* **billing:** refuse plane URLs that are not absolute https ([dc4a474](https://github.com/wolfymaster/woofx3-ui/commit/dc4a474c16be39e7fc50a9036a1ea5cece71b055))
* **engines:** only the org owner may delete an engine ([64299a7](https://github.com/wolfymaster/woofx3-ui/commit/64299a7f16374b89a8ee1da0937abeb38532d70e))
* **engines:** restrict engine url changes to the org owner ([0438874](https://github.com/wolfymaster/woofx3-ui/commit/0438874a2a051f2aa52180b5116ae43a664ba30d))

## [0.12.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.11.0...woofx3-v0.12.0) (2026-11-17)

### Features

* **account:** use the dashboard frame and tier cards for choosing a plan ([d849a84](https://github.com/wolfymaster/woofx3-ui/commit/d849a843912b52fa869371703ac5cc3b457cb637))
* **auth:** dress the signed-out screens like the marketing site ([e97bc79](https://github.com/wolfymaster/woofx3-ui/commit/e97bc791bb208efc805e95f3ef577418a523c2ac))
* **auth:** publish a signed-in hint for the marketing site ([04db768](https://github.com/wolfymaster/woofx3-ui/commit/04db768325f778cc0bae0aa47bfdd73a5b9250de))

## [0.11.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.10.0...woofx3-v0.11.0) (2026-11-16)

### Features

* **account-portal:** create another engine from the Engines page ([69f6a68](https://github.com/wolfymaster/woofx3-ui/commit/69f6a68f6d0db73c9de38daa848b85d1754ee036))
* **account-portal:** key the portal to the person at /account ([cfcba95](https://github.com/wolfymaster/woofx3-ui/commit/cfcba952e4fb7732465b3e4bca31bba99b10f589))
* **account-portal:** offer an engine to a user with no organization ([a2250aa](https://github.com/wolfymaster/woofx3-ui/commit/a2250aabe02e91efcf01d17ba4ec6e764687d5ad))
* **account-portal:** one Account entry in the profile menu ([bd39acb](https://github.com/wolfymaster/woofx3-ui/commit/bd39acb658153842289edde0006d9169ba0fa8d8))
* **auth:** check password sign-up with Cloudflare Turnstile ([c3da27a](https://github.com/wolfymaster/woofx3-ui/commit/c3da27aee68d75d56a6ee0ad09771df840656803))
* **onboarding:** make an organization only when an engine is chosen ([b69d0d7](https://github.com/wolfymaster/woofx3-ui/commit/b69d0d7c396ce36030cc3a76379a65847799e0ab))
* **onboarding:** send a user with no organization to their account ([e2612a0](https://github.com/wolfymaster/woofx3-ui/commit/e2612a047288b054c85c11b8eae9927c2cdfbdfc))
* **sponsorships:** /sponsor/start confirm screen ([fcc2924](https://github.com/wolfymaster/woofx3-ui/commit/fcc29240d219060de37a535927dd65b02339be07))
* **sponsorships:** confirm a return from the card-update page ([db6a31b](https://github.com/wolfymaster/woofx3-ui/commit/db6a31bbb3c17c4f80370c0e6f2667eeabe1abad))
* **sponsorships:** sponsorship section and sponsor rows in the portal ([0d46c2b](https://github.com/wolfymaster/woofx3-ui/commit/0d46c2bee255aeb22a1c3913c8618706a160f2f2))

### Bug Fixes

* **account-portal:** an org with no billing yet has no invoices, not an error ([c624abe](https://github.com/wolfymaster/woofx3-ui/commit/c624abe6d1c198979540e40dc4c8da2881a01af2))
* **account-portal:** no back-to-dashboard link for a viewer with no engine ([0f654ae](https://github.com/wolfymaster/woofx3-ui/commit/0f654aed0e4dba393f4d58c81e1e2fe483366ba1))
* **account-portal:** show one error, not an empty state, when billing fails ([0a44c28](https://github.com/wolfymaster/woofx3-ui/commit/0a44c283e680f0ab2100af4548bc558c63949347))
* **account-portal:** show payment rows as each lookup answers ([ac67f33](https://github.com/wolfymaster/woofx3-ui/commit/ac67f33f4631ac5e8b41129e3b1cabc6c0543709))
* **account-portal:** stack People and Engines rows at phone widths ([9d79e2c](https://github.com/wolfymaster/woofx3-ui/commit/9d79e2cce04c15f67d187d4be9d8885ab9054275))
* **account-portal:** tell same-named organizations apart in the switcher ([eb3b515](https://github.com/wolfymaster/woofx3-ui/commit/eb3b515a05ed559c378b312cc63e775e5180feb6))
* **auth:** bound the wait after sign-in and stop on a session-less result ([11c2972](https://github.com/wolfymaster/woofx3-ui/commit/11c2972abf83e55a99ffb67397cac8c59c54def3))
* **billing:** reflow the payments list at phone widths and drop an empty link column ([501698c](https://github.com/wolfymaster/woofx3-ui/commit/501698c8f941501854b336dafcbe98539c75a27e))
* **instances:** only the owner renames an engine ([87973db](https://github.com/wolfymaster/woofx3-ui/commit/87973dbe5d4059949eaef9f4076e2ec62454d530))
* **organizations:** only the owner renames the organization ([f2bdfac](https://github.com/wolfymaster/woofx3-ui/commit/f2bdfac8dac293990438f95bcfa77aa2b07034a3))
* **setup:** send a user with no engine to their account like the dashboard does ([0dac834](https://github.com/wolfymaster/woofx3-ui/commit/0dac83431c2a71beef09312657dfd29b93bb2de8))
* **sponsorships:** a sponsor's cancel always ends at period end ([a36fc5c](https://github.com/wolfymaster/woofx3-ui/commit/a36fc5cbf5c2006f192b00f8e1be7fe533f471dc))
* **sponsorships:** a sponsorship set to end reads Ending, not Active ([69a7fbf](https://github.com/wolfymaster/woofx3-ui/commit/69a7fbfda52933ba110f70d4d3ebfbb7d245b957))
* **sponsorships:** the cancel dialog's dismiss button says Keep sponsorship ([a70a01d](https://github.com/wolfymaster/woofx3-ui/commit/a70a01d791c942e59b791df450a594b0714a55f8))

## [0.10.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.9.0...woofx3-v0.10.0) (2026-11-14)

### Features

* **org-portal:** consolidate the account portal into four task tabs ([784cc59](https://github.com/wolfymaster/woofx3-ui/commit/784cc59d7674788fb17de85e3105272661a95d32))

## [0.9.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.8.0...woofx3-v0.9.0) (2026-11-14)

### Features

* **onboarding:** add a duck game on the finish page's level meter ([484e637](https://github.com/wolfymaster/woofx3-ui/commit/484e637c3ce476e69b867f41f71452e0fc91b577))

### Reverts

* **onboarding:** bring back the animated level meter, drop the duck game ([ef77f56](https://github.com/wolfymaster/woofx3-ui/commit/ef77f56fde8e2130255e506ff170d466d0b38757))

## [0.8.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.7.0...woofx3-v0.8.0) (2026-11-13)

### Features

* **marketplace:** buy every listing through the billing plane ([d0669c9](https://github.com/wolfymaster/woofx3-ui/commit/d0669c9efc1a089fc48cd8cebc174bdee34ea150))
* **onboarding:** give the wait room a duck game and a fake chat ([edfba31](https://github.com/wolfymaster/woofx3-ui/commit/edfba31ef5833c2ed86508758be51923d87a9314))
* **onboarding:** let the finish wait go back to the overlay and announce readiness ([bd41d73](https://github.com/wolfymaster/woofx3-ui/commit/bd41d7351363ff8e36651e8b9789f28bd2771475))
* **onboarding:** make the finish wait a wait room with scene prep to do ([8716948](https://github.com/wolfymaster/woofx3-ui/commit/87169482bdc46e44342d68fddd7e8a27fe78304f))
* **onboarding:** open the dashboard while the engine starts, with a status and a gated body ([df36b8b](https://github.com/wolfymaster/woofx3-ui/commit/df36b8bd260d0dc0887f7155a1cac3c459b3bbeb))
* **onboarding:** say what the engine build is doing and how long it has been ([e8ae8a2](https://github.com/wolfymaster/woofx3-ui/commit/e8ae8a21a003b7acbe5014193d0250bc89547038))

### Bug Fixes

* **onboarding:** let an invitee set up their own engine ([ca134c4](https://github.com/wolfymaster/woofx3-ui/commit/ca134c446699c8243b8827880db1fe51a6b4093a))

## [0.7.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.6.0...woofx3-v0.7.0) (2026-11-11)

### Features

* **marketplace:** ask for install approval from the listing's declarations ([67ee0d9](https://github.com/wolfymaster/woofx3-ui/commit/67ee0d96c5111d4238b6c3c64fd051b3195a08d5))
* **marketplace:** install through a license on engines that take keys ([dcfe4fe](https://github.com/wolfymaster/woofx3-ui/commit/dcfe4fe5278b96d9a515f8785cef92d39f97c82a))
* **marketplace:** only the account owner starts a payment ([fbd55a4](https://github.com/wolfymaster/woofx3-ui/commit/fbd55a4bdd8764351c9c4a13c541929574840450))
* **marketplace:** pay for a module through billing and follow the payment back ([1e9f4d1](https://github.com/wolfymaster/woofx3-ui/commit/1e9f4d1ab1583813393b75e95c81b9a9f6beacae))
* **modules:** only owners and admins see a module's license key ([2c04ddf](https://github.com/wolfymaster/woofx3-ui/commit/2c04ddf79abfb4e974f3257093eb935e10f5c15f))
* **modules:** show an installed module's license key, hidden until asked ([8754ead](https://github.com/wolfymaster/woofx3-ui/commit/8754ead1bb753255cce66c56cead99322a88da1a))

### Bug Fixes

* **billing:** ask for a checkout's state as the organization it is for ([f1bac91](https://github.com/wolfymaster/woofx3-ui/commit/f1bac91b1c5ea5e740d8a60ccc9660b25294915b))
* **engine:** name the role type in engine types, not Convex's ([53a1203](https://github.com/wolfymaster/woofx3-ui/commit/53a1203d8fa8d77cff7a184c4ed23aa99f1b9945))
* **marketplace:** follow a purchase on the engine that opened it ([8b15bc3](https://github.com/wolfymaster/woofx3-ui/commit/8b15bc3f193da1ad7afaac5fc1db2f318994e64c))
* **marketplace:** gate purchases and license keys on the organization role ([87ef969](https://github.com/wolfymaster/woofx3-ui/commit/87ef9695d166ddf57621cacbefbc383f0a81e381))
* **marketplace:** read the caller's role through the engine gateway ([83733e1](https://github.com/wolfymaster/woofx3-ui/commit/83733e14987439a9f0efb10ddf9d1d87b460960f))

## [0.6.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.5.0...woofx3-v0.6.0) (2026-11-10)

### Features

* **access:** the dashboard needs an engine ([978fbdd](https://github.com/wolfymaster/woofx3-ui/commit/978fbdde647d4694612a693ed413439fbdb5b7d3))
* **billing:** call the management plane for checkout, portal and invoices ([b86adac](https://github.com/wolfymaster/woofx3-ui/commit/b86adac906be6348b8d2aea801eb03c9d3ac8161))
* **billing:** finish checkout on the return page ([8e86925](https://github.com/wolfymaster/woofx3-ui/commit/8e86925f1cb67a1bead9c6e4260fc613f5fbae23))
* **billing:** payment provider adapter with Stripe ([d1a8d1a](https://github.com/wolfymaster/woofx3-ui/commit/d1a8d1a68de3fe8d4440fbf880814791f60c21fd))
* **billing:** warn the owner in-app and by email ([3c02dc4](https://github.com/wolfymaster/woofx3-ui/commit/3c02dc44a3f9a14ef8fa04384188a511c03f68ea))
* **entitlements:** availability, plan, state and add-ons ([ce3132e](https://github.com/wolfymaster/woofx3-ui/commit/ce3132ea62070ed7d80bab0cd372215a1e205cb1))
* **invites:** an invitation grants one engine ([08498bc](https://github.com/wolfymaster/woofx3-ui/commit/08498bca6c5fc0a42a98bc2bd6ed94d4394f8c89))
* **onboarding:** start the trial before the engine is built ([61d482a](https://github.com/wolfymaster/woofx3-ui/commit/61d482ad427f3e016bdf1f48c15646ee30152c55))
* **org-portal:** organization and billing pages at /org ([bcde52a](https://github.com/wolfymaster/woofx3-ui/commit/bcde52a60675a1fd82f9d2716268beaca8222d84))
* **org-portal:** remove "Create another engine" from the Engines page ([4077218](https://github.com/wolfymaster/woofx3-ui/commit/40772186fc2380f01dbdd5208d86380ccbd91922))
* **org-portal:** send ?start=trial without an engine to onboarding ([4e3bf1c](https://github.com/wolfymaster/woofx3-ui/commit/4e3bf1cbd26db7e580f2cf379077e86ad6fca710))
* **org:** only the owner creates engines ([bfd5dbb](https://github.com/wolfymaster/woofx3-ui/commit/bfd5dbbee147ca27380be1f6249f85d1f9d32942))
* **settings:** personal settings page ([ddb1584](https://github.com/wolfymaster/woofx3-ui/commit/ddb1584de3da98c76b527999720e7281ba492814))
* **team:** show member emails to the org owner only, masked by default ([b8cde22](https://github.com/wolfymaster/woofx3-ui/commit/b8cde22304979cc1da34fb63c488ec8cca64a29f))
* **team:** team lists this engine's members ([f59b1cf](https://github.com/wolfymaster/woofx3-ui/commit/f59b1cf715f9dff02fc7aba6d5ab3b39aef7834c))
* **ui:** engine switcher in the profile menu ([3e00cb5](https://github.com/wolfymaster/woofx3-ui/commit/3e00cb54d81740cfa8ba52215b4222479dc9ef80))
* **ui:** rename the engine in Engine Settings ([9f66c0b](https://github.com/wolfymaster/woofx3-ui/commit/9f66c0bf9c551a3b819357026312af729731cdd2))

### Bug Fixes

* **accept-invite:** log an unexpected accept failure with its request id ([fceabba](https://github.com/wolfymaster/woofx3-ui/commit/fceabba6e0154f2470821f72b11db61e4b8d24c8))
* **access:** type the suspended reason from the entry ([3c98c6c](https://github.com/wolfymaster/woofx3-ui/commit/3c98c6cdb891d823a1d8b3bf61b8d5d119859f42))
* **billing:** refuse checkout while an operator suspends the org ([51f2788](https://github.com/wolfymaster/woofx3-ui/commit/51f2788f57c1646336aae51e6fd2a31b3a7e88d3))
* **billing:** retry ensure on the Convex scheduler and sharpen checkout copy ([5ad80c3](https://github.com/wolfymaster/woofx3-ui/commit/5ad80c335d86857bbc44c497b79d6164f6e2bf32))
* **billing:** send a failing subscription to the portal, not checkout ([ef305b4](https://github.com/wolfymaster/woofx3-ui/commit/ef305b4c2acb83ac81e91a2a7dfe2b17483d52da))
* **copy:** point at the profile menu's engine switch, not a workspace ([647e07c](https://github.com/wolfymaster/woofx3-ui/commit/647e07ce7ae40d3533b9b7c3ea4458210442cc60))
* **deps:** bump convex to 1.46+ for the migrations runner ([44377fd](https://github.com/wolfymaster/woofx3-ui/commit/44377fdcf8240319747d411de1b9f3fc0e9ea42b))
* **entitlements:** pass the clock into queries that resolve entitlements ([928b54b](https://github.com/wolfymaster/woofx3-ui/commit/928b54bb6e652a46b0e81f73b800654277127f07))
* **invitations:** answer full seats and wrong account on accept as outcomes ([0be6d32](https://github.com/wolfymaster/woofx3-ui/commit/0be6d32f3b6eecdca7342bed39805ed80c626eaf))
* **invites:** accept answers expected outcomes as values and the page explains them ([ef7e342](https://github.com/wolfymaster/woofx3-ui/commit/ef7e342f54f1a716e3cbd3e1500de8d0e08688bc))
* **onboarding:** keep the plan prompt outside the org portal's build boundary ([c72f5be](https://github.com/wolfymaster/woofx3-ui/commit/c72f5be7496670a0b46fd4f83e304e9e555986e1))
* **org-portal:** start a trial only for someone on no engine ([3c2303d](https://github.com/wolfymaster/woofx3-ui/commit/3c2303d876fe772696fe55bd9665901452be9f83))
* **orgs:** show no seat limit for orgs with only self-hosted engines ([c8ced25](https://github.com/wolfymaster/woofx3-ui/commit/c8ced25bd57121bf378ff962b350cda67d40f998))
* **portal:** handle a billing projection with no plan or a labelled discount ([2c691e6](https://github.com/wolfymaster/woofx3-ui/commit/2c691e6580a8807cfe5f7a5afe4e917a4f72f2c4))
* **settings:** clear the password error when either field is edited ([ef080c6](https://github.com/wolfymaster/woofx3-ui/commit/ef080c6bc05bb02dae47d782a68facf8d2b86a30))
* **settings:** tell a rate-limited password change from a wrong one ([af5c23b](https://github.com/wolfymaster/woofx3-ui/commit/af5c23b11beee6af0379fa75ccc92fc678a04700))
* **team:** gate the invite page on the engine-admin check the server enforces ([1df0739](https://github.com/wolfymaster/woofx3-ui/commit/1df0739a3850cf5513661fc43abf7e0f534aad73))
* **team:** keep the email toggle label stable and name the mask ([47c7002](https://github.com/wolfymaster/woofx3-ui/commit/47c7002285bf7756cfe864bf78f7086e2db55c8d))
* **team:** pass the clock into invitations.listForEngine ([af5a0f8](https://github.com/wolfymaster/woofx3-ui/commit/af5a0f8c10f2588021eb963a728a450d6d3e227e))
* **team:** show refusal messages instead of request ids ([8d062bb](https://github.com/wolfymaster/woofx3-ui/commit/8d062bbbefabd058885273f531a00f44eba7e245))
* **ui:** cap engine names at 100 characters ([ebc7e38](https://github.com/wolfymaster/woofx3-ui/commit/ebc7e389367a8d3f845e09d1399b2108eb7fe49f))
* **ui:** show a coded ConvexError's message ([df79c5d](https://github.com/wolfymaster/woofx3-ui/commit/df79c5d6a228f5609ec8a57959c6752d5d43dbe3))

## [0.5.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.4.0...woofx3-v0.5.0) (2026-11-10)

### Features

* **desktop:** move update toast to top right, add dismiss and header icon ([c597377](https://github.com/wolfymaster/woofx3-ui/commit/c59737741df6e764bcf7e641c1c7794c7a9c0b1e))

### Bug Fixes

* **client:** read the header user without casting to any ([da86633](https://github.com/wolfymaster/woofx3-ui/commit/da86633bf74bba7e4fa2d5682f5cd203d24b7933))
* **desktop:** drop the static "On this computer" label from the local header ([ab1f4d6](https://github.com/wolfymaster/woofx3-ui/commit/ab1f4d62bc5c6e28d301151979618d941762d696))
* **marketplace:** keep only http(s) author and credit links ([6a6b21d](https://github.com/wolfymaster/woofx3-ui/commit/6a6b21d8ab6ec21d86cf3e896f2e775ece89d580))
* **modules:** bundle Monaco so the file viewer loads under the desktop CSP ([8e25f71](https://github.com/wolfymaster/woofx3-ui/commit/8e25f715ee40bda328fbbdf5f686de94ecf27376))

### Performance Improvements

* **convex:** send the alert list only the fields its readers use ([099514f](https://github.com/wolfymaster/woofx3-ui/commit/099514f2595d2f1119c3cf1d36f019d083cce504))

## [0.4.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.3.0...woofx3-v0.4.0) (2026-11-09)

### ⚠ BREAKING CHANGES

* **convex:** remove pairing a companion with a code

### Code Refactoring

* **convex:** remove pairing a companion with a code ([fa555f4](https://github.com/wolfymaster/woofx3-ui/commit/fa555f48dd83a215efc1d0e9838cf9069e0355b9))

## [0.3.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.2.2...woofx3-v0.3.0) (2026-11-07)

### Features

* **layout:** open the section from a header menu on phones ([d459ced](https://github.com/wolfymaster/woofx3-ui/commit/d459ced2da5a7b0506260255a494ca2fae4933c7))
* **layout:** show list or detail, not both, on phones ([7271957](https://github.com/wolfymaster/woofx3-ui/commit/7271957c23f169f4222cfad87ee0688ac3221333))

### Bug Fixes

* **admin:** list YouTube and Discord as coming soon, not connectable ([64f75c5](https://github.com/wolfymaster/woofx3-ui/commit/64f75c59ef2cd45a3860e8c2d40b6af23b698148))
* **admin:** sentence-case section titles and describe engine sync plainly ([52135a5](https://github.com/wolfymaster/woofx3-ui/commit/52135a5209565f850d3c42603e0a11b1e2b03061))
* **alerts:** quiet the platform headers and stop the test form scrolling ([fb4c7ba](https://github.com/wolfymaster/woofx3-ui/commit/fb4c7baf6e5294a54a912bf7689a5e246685802b))
* **dashboard:** line panels up with the bar above and shorten the macro hint ([b29b289](https://github.com/wolfymaster/woofx3-ui/commit/b29b289125956b80bcda2a64deecb2e0bbd19af7))
* **feedback:** sort with the same segmented switch as other lists ([45f282f](https://github.com/wolfymaster/woofx3-ui/commit/45f282ff0a47f4bd0340e37aa070984eb492079e))
* **layout:** fit the dashboard and list pages on a phone ([b2dc463](https://github.com/wolfymaster/woofx3-ui/commit/b2dc463071c8b86ee1a3f848d5d01ae5dadc64ad))
* **layout:** name Ctrl, not Command, in the quick actions hint off Apple ([52cfb28](https://github.com/wolfymaster/woofx3-ui/commit/52cfb28a9d69e100c73b3edf4a8a1f65ca26e08e))
* **layout:** time the phone section menu like the app's other sheets ([1c9de4c](https://github.com/wolfymaster/woofx3-ui/commit/1c9de4c82e805daed339b3af896d2220e925edc0))
* **marketplace:** keep hero copy off the art and banners uncropped ([5cbd11f](https://github.com/wolfymaster/woofx3-ui/commit/5cbd11fcac52f929eef7ba9e984e99af155976b9))
* **marketplace:** shape banner art to the rendition it shows ([d7f8fb0](https://github.com/wolfymaster/woofx3-ui/commit/d7f8fb019ac1bf5a2bfa792178ce36e2e7374717))
* **marketplace:** show featured and category banners uncropped at 16:9 ([967eb15](https://github.com/wolfymaster/woofx3-ui/commit/967eb151e793bf566197de8f30f035842752b4fd))
* **nav:** keep the entries nested under Alerts visible on every page ([f36fb4d](https://github.com/wolfymaster/woofx3-ui/commit/f36fb4d3bb6886044f7b61d0fd283734680562f8))
* **scenes:** give counter, timer, queue and database widgets their icons ([3045f58](https://github.com/wolfymaster/woofx3-ui/commit/3045f581086166b0561f5b852721833a09c086a8))
* **scenes:** keep the widget placeholder's label readable at any zoom ([8270dae](https://github.com/wolfymaster/woofx3-ui/commit/8270dae3677703ffa889fca64fbda49d950dfca4))
* **scenes:** label autosave as a draft and Publish as going live ([20dc994](https://github.com/wolfymaster/woofx3-ui/commit/20dc9949fef22f556fc6996c2e699878e07d868a))
* **setup:** write the connect page's heading in sentence case ([b1439fb](https://github.com/wolfymaster/woofx3-ui/commit/b1439fb143ca87f2df905451f440ec19b64cd930))
* **starter-packs:** quiet the per-card buttons and stop repeating the block reason ([bfaf2b0](https://github.com/wolfymaster/woofx3-ui/commit/bfaf2b06803897e8ad399671d105d5f803cd7d5a))
* **ui:** drop the page intro's button that repeats the page's own action ([aacbc76](https://github.com/wolfymaster/woofx3-ui/commit/aacbc768fb35dbdc305685aeaa2a088fe2de028d))
* **ui:** empty states say what is missing and stop repeating the page button ([cd48cde](https://github.com/wolfymaster/woofx3-ui/commit/cd48cde9b8692a604625cc4f5a1233a4f90a9c62))
* **ui:** grey out row delete icons until hovered ([0521d21](https://github.com/wolfymaster/woofx3-ui/commit/0521d21542caa44d80d8a6824df90003ea3e726a))
* **ui:** honour reduced motion across the app ([d498b56](https://github.com/wolfymaster/woofx3-ui/commit/d498b56795c39f1a4cfb1811e34d9c1bf08f9126))
* **ui:** make section card titles smaller than the page title ([8898dcd](https://github.com/wolfymaster/woofx3-ui/commit/8898dcdcfb1fa1a2fd7c9f1511f2adf8168455fd))
* **ui:** open side sheets in 300ms instead of 500ms ([fc063d5](https://github.com/wolfymaster/woofx3-ui/commit/fc063d5d29e6d090df38df1696e522d8f7e18fe8))
* **ui:** write the remaining Title Case dialog titles in sentence case ([ed4b079](https://github.com/wolfymaster/woofx3-ui/commit/ed4b0799cecadf432d5eda6aef64e2bb48d5be8b))
* **workflows:** keep the editor header readable on a phone ([f068eff](https://github.com/wolfymaster/woofx3-ui/commit/f068eff0356febc38da6f9428f568214cc1f5966))
* **workflows:** quiet the header Save when nothing is unsaved ([c146c96](https://github.com/wolfymaster/woofx3-ui/commit/c146c96945b1b3a4806aef42071fe04b4276913e))
* **workflows:** wrap the editor header's actions on a phone ([c036d50](https://github.com/wolfymaster/woofx3-ui/commit/c036d50fa233217bcf3675057cba4f0954a15927))

## [0.2.2](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.2.1...woofx3-v0.2.2) (2026-11-07)

### Bug Fixes

* **alerts:** read wildcard-named events through their trigger ([1c23f22](https://github.com/wolfymaster/woofx3-ui/commit/1c23f2215d7bb6e73fb5f44b9b6b43e45516b196))
* **desktop:** bundle engine v0.68.4 ([8925ea2](https://github.com/wolfymaster/woofx3-ui/commit/8925ea2c0934703cef102cd04dbc67d5c560e447))
* **scenes:** keep the preview's widgets running when toggling Live Update ([1acdcad](https://github.com/wolfymaster/woofx3-ui/commit/1acdcad46b221454fa642c1688284a7bfa9fe506))

## [0.2.1](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.2.0...woofx3-v0.2.1) (2026-11-06)

### Bug Fixes

* **desktop:** bundle engine v0.68.2 ([99a87c2](https://github.com/wolfymaster/woofx3-ui/commit/99a87c2572f7aea9e3af34f59c6e0bfdde000f76))

## [0.2.0](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.1.6...woofx3-v0.2.0) (2026-11-06)

### ⚠ BREAKING CHANGES

* **desktop:** remove the companion window and pairing with a code

### Features

* **desktop:** give local mode the first run hosted setup has ([95c15a4](https://github.com/wolfymaster/woofx3-ui/commit/95c15a48001700f641e6ae97576ab4ad1ab816bc))
* **desktop:** offer a ready update in the dashboard ([35f0950](https://github.com/wolfymaster/woofx3-ui/commit/35f0950c441efdc7b882efb4ecb09ce8c4f87341))

### Bug Fixes

* **alerts:** hide raw event ids in the test-alert picker ([ece0647](https://github.com/wolfymaster/woofx3-ui/commit/ece06477343672289d12f42494c75932fd9755f3))
* **databases:** edit a yes/no cell with a switch ([e4287a8](https://github.com/wolfymaster/woofx3-ui/commit/e4287a8c4377fa2f28f7fa67c60b3f889401214a))
* **desktop:** grant the dashboard open_external_url ([82817e8](https://github.com/wolfymaster/woofx3-ui/commit/82817e87e0d66d26ac97cf03cfd0a7dd021f4016))
* **desktop:** keep why a link could not be parsed ([64f732f](https://github.com/wolfymaster/woofx3-ui/commit/64f732f15104b64837d523246f529433366d4f10))
* **desktop:** open web pages from the dashboard in the system browser ([7082455](https://github.com/wolfymaster/woofx3-ui/commit/7082455f8cea261d27e8bed46954a8ec9bec4971))
* **desktop:** send links that leave the app to the system browser ([4512cbd](https://github.com/wolfymaster/woofx3-ui/commit/4512cbdcd88ee0bb521d86d36a4f42750733c324))
* **desktop:** show Admin as the header's utility icon in local mode ([566696f](https://github.com/wolfymaster/woofx3-ui/commit/566696fa242402e5c4a09ecd87f4707ef2e55180))
* **forms:** open the save-to-database dialog on the current database ([085823c](https://github.com/wolfymaster/woofx3-ui/commit/085823c872fca56c45a970f80d769c7fafc5813c))
* **forms:** reuse a database column named like the question ([c4185a9](https://github.com/wolfymaster/woofx3-ui/commit/c4185a91854a88bb716e7180922933b5a3759200))
* **moderation:** show a bad phrase only beside the phrase ([23870c2](https://github.com/wolfymaster/woofx3-ui/commit/23870c2ae8c8ae58156592ecb73733f35b6104d9))
* **resources:** name databases and forms instead of showing their ids ([a76a9bf](https://github.com/wolfymaster/woofx3-ui/commit/a76a9bf05c710c3e935b101550146a2c758c3d8e))
* **ui:** say trigger, not workflow, on the screens that just shipped ([0adac11](https://github.com/wolfymaster/woofx3-ui/commit/0adac11c0ec8c9c18151b062fe659bd198165ac0))

### Code Refactoring

* **desktop:** remove the companion window and pairing with a code ([7570457](https://github.com/wolfymaster/woofx3-ui/commit/75704576ef5c15c18b792914d4be80c69d8e1457))

## [0.1.6](https://github.com/wolfymaster/woofx3-ui/compare/woofx3-v0.1.5...woofx3-v0.1.6) (2026-11-05)

### Bug Fixes

* **desktop:** reach Admin and Integrations from local mode ([8bf348e](https://github.com/wolfymaster/woofx3-ui/commit/8bf348e001323a07ad9dd581cf8c7d3e43be3fc6))
