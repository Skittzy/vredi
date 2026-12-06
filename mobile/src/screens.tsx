import { ImpactCard } from './impact-card';
import { valuationLabel } from './valuation-summary';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Linking, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { type Destination, type DetectedItem, type PipelineNotice, type PipelineTrace, type ScanQuestion, type ScanResult } from './pipeline';
import { continuationFillTarget, questionPauseTarget } from './loading-progress';
import { liveStageLabel } from './loading-copy';
import { categoryName, useLanguage, type Language } from './language';
import { localizedQuestion } from './question-copy';
import { resultActions, type ResultAction } from './result-actions';
import { ResultRecycling } from './result-recycling';
import { wasteTypeForItem, type WasteType } from './recycling-map';
import { colors, styles as s } from './styles';
import { Button, Eyebrow, Icon, Thumbnail } from './ui';

function itemName(item: DetectedItem | undefined, language: Language) {
  if (!item) return language === 'mk' ? 'Предмет' : 'Item';
  return [item.make, item.model].filter(Boolean).join(' ') || categoryName(item.category, language);
}

export function Question({ data, photo, onAnswer, onDetailPhoto, onBack, onDiagnostics }: {
  data: ScanQuestion;
  photo?: string;
  onAnswer: (answer: string) => void;
  onDetailPhoto?: () => void;
  onBack: () => void;
  onDiagnostics?: () => void;
}) {
  const { language, text } = useLanguage();
  const [selected, setSelected] = useState<string>();
  const [detail, setDetail] = useState('');
  const acceptsText = data.input_kind !== 'photo';
  const answerOptions: Array<{ label: string; value: string; hint?: string }> = data.answer_kind === 'subject'
    ? (data.subject_options ?? []).map(value => ({ label: value, value }))
    : data.answer_kind === 'identity'
    ? data.suggestions.slice(0, 2).map(suggestion => ({
      label: suggestion.label,
      value: suggestion.value,
      hint: text(
        `${suggestion.evidence_count} извори го поддржуваат предлогот`,
        `${suggestion.evidence_count} supporting sources`,
      ),
    }))
    : !acceptsText ? [] : [text('Да', 'Yes'), text('Не', 'No')]
      .map(value => ({ label: value, value }));
  const progress = data.answer_kind === 'subject' ? text('Избор', 'Select')
    : `${data.question_number} ${text('од', 'of')} ${data.max_questions}`;

  return <View style={s.questionScreen}>
    <View style={s.stateTopBar}>
      <Pressable accessibilityRole="button" accessibilityLabel={text('Назад', 'Back')} onPress={onBack} style={({ pressed }) => [s.iconButton, pressed && s.pressed]}>
        <Icon name="chevron-back" size={24} />
      </Pressable>
      <View style={s.progressTrack}><View style={s.progressFill} /></View>
      <View style={s.progressPill}><Text style={s.progressCount}>{progress}</Text></View>
    </View>

    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.questionContent}>
      <View style={s.questionContext}>
        <Thumbnail uri={photo} />
        <View style={s.flex}>
          <Text style={s.contextLabel}>{text('ПРЕПОЗНАЕН ПРЕДМЕТ', 'RECOGNIZED ITEM')}</Text>
          <Text numberOfLines={2} style={s.contextTitle}>{itemName(data.item, language)}</Text>
          <Text style={s.small}>{categoryName(data.item.category, language)}</Text>
        </View>
      </View>

      <View style={s.questionCopy}>
        <Text style={s.contextLabel}>{data.answer_kind === 'subject'
          ? text('ИЗБЕРИ ГО ПРЕДМЕТОТ', 'CHOOSE THE ITEM') : data.answer_kind === 'identity'
          ? text('ДА ГО ПОТВРДИМЕ МОДЕЛОТ', 'CONFIRM THE EXACT MODEL')
          : text('УШТЕ ЕДНО НЕШТО', 'ONE MORE THING')}</Text>
      <Text style={s.questionTitle}>{localizedQuestion(data, language)}</Text>
        <Text style={s.body}>{text('Одговорот може да ја смени препораката и проценетата цена.', 'Your answer may change the recommendation and estimated price.')}</Text>
      </View>

      <Notices notices={data.notices} />

      {answerOptions.length > 0 && <View style={s.answerGroup} accessibilityRole="radiogroup">
        {answerOptions.map(option => <Answer
          key={option.value}
          label={option.label}
          hint={option.hint}
          selected={selected === option.value}
          onPress={() => {
            setSelected(option.value);
            setDetail('');
            onAnswer(option.value);
          }}
        />)}
      </View>}

      {data.answer_kind === 'identity' && <Pressable
        accessibilityRole="button"
        onPress={() => onAnswer(text('Не знам', "I don't know"))}
        style={({ pressed }) => [s.unknownAnswer, pressed && s.pressed]}
      >
        <Text style={s.unknownAnswerText}>{text('Не знам — продолжи без модел', "I don't know — continue without a model")}</Text>
      </Pressable>}

      {acceptsText && data.answer_kind !== 'subject' && <View style={s.answerDetail}>
        <Text style={s.questionFooterLabel}>{text('Или напиши краток одговор', 'Or write a short answer')}</Text>
        <FreeAnswer
          value={detail}
          onChange={value => { setDetail(value); if (value) setSelected(undefined); }}
          onSubmit={() => detail.trim() && onAnswer(detail.trim())}
          placeholder={data.answer_kind === 'identity'
            ? text('Внеси го точниот модел', 'Enter the exact model')
            : text('На пример: масивно дрво', 'For example: solid wood')}
        />
      </View>}
      {data.allows_photo && onDetailPhoto && <View style={s.labelPhotoAction}>
        <Text style={s.questionFooterLabel}>{data.input_kind === 'photo'
          ? text('Потребна е фотографија', 'A photo is needed')
          : text('Можеш и да фотографираш', 'You can also take a photo')}</Text>
        <Text style={s.questionFooterHint}>{text(
          `Фотографирај го бараниот детал остро и со добро светло. Фотографија ${data.photos_used + 1} од најмногу ${data.max_photos}.`,
          `Keep the requested detail sharp and well lit. Photo ${data.photos_used + 1} of at most ${data.max_photos}.`,
        )}</Text>
        <Button label={text('Фотографирај го деталот', 'Photograph the detail')} secondary onPress={onDetailPhoto} />
      </View>}
      {onDiagnostics && <Button label={text('Отвори дијагностика', 'Open diagnostics')} secondary onPress={onDiagnostics} />}
    </ScrollView>

  </View>;
}

function FreeAnswer({ value, placeholder, disabled = false, compact = false, onChange, onSubmit }: {
  value: string;
  placeholder: string;
  disabled?: boolean;
  compact?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const { text } = useLanguage();
  const canSubmit = !!value.trim() && !disabled;
  return <View style={[s.answerInputShell, compact && s.answerInputShellCompact]}>
    <TextInput
      accessibilityLabel={text('Краток одговор', 'Short answer')}
      editable={!disabled}
      maxLength={500}
      multiline={!compact}
      onChangeText={onChange}
      onSubmitEditing={() => canSubmit && onSubmit()}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      returnKeyType="done"
      style={[s.answerInput, compact && s.answerInputCompact]}
      value={value}
    />
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text('Испрати одговор', 'Submit answer')}
      accessibilityState={{ disabled: !canSubmit }}
      disabled={!canSubmit}
      onPress={onSubmit}
      style={({ pressed }) => [s.answerInputSubmit, !canSubmit && s.answerInputSubmitDisabled, pressed && s.pressed]}
    >
      {disabled ? <ActivityIndicator size="small" color={colors.ink} /> : <Icon name="arrow-forward" size={21} color={colors.ink} />}
    </Pressable>
  </View>;
}

function Answer({ label, hint, selected, onPress }: {
  label: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return <Pressable
    accessibilityRole="radio"
    accessibilityLabel={label}
    accessibilityState={{ checked: selected }}
    onPress={onPress}
    style={({ pressed }) => [s.answer, selected && s.answerSelected, pressed && s.pressed]}
  >
    <View style={s.flex}>
      <Text style={[s.answerText, selected && s.answerTextSelected]}>{label}</Text>
      {hint && <Text style={[s.answerHint, selected && s.answerTextSelected]}>{hint}</Text>}
    </View>
    <View style={[s.answerRadio, selected && s.answerRadioSelected]}>
      {selected && <View style={s.answerRadioDot} />}
    </View>
  </Pressable>;
}

function LoadingQuestionCard({ data, disabled, onAnswer, onDetailPhoto }: {
  data: ScanQuestion;
  disabled: boolean;
  onAnswer: (answer: string) => void;
  onDetailPhoto?: () => void;
}) {
  const { language, text } = useLanguage();
  const [selected, setSelected] = useState<string>();
  const [detail, setDetail] = useState('');
  const acceptsText = data.input_kind !== 'photo';
  const choices: Array<{ label: string; value: string; hint?: string }> = data.answer_kind === 'subject'
    ? (data.subject_options ?? []).map(value => ({ label: value, value }))
    : data.answer_kind === 'identity'
    ? data.suggestions.slice(0, 2).map(suggestion => ({
      label: suggestion.label,
      value: suggestion.value,
      hint: text(
        `${suggestion.evidence_count} извори`,
        `${suggestion.evidence_count} sources`,
      ),
    }))
    : !acceptsText ? [] : [text('Да', 'Yes'), text('Не', 'No')]
      .map(value => ({ label: value, value }));

  return <View accessibilityLiveRegion="polite" style={s.loadingQuestionCard}>
    <View style={s.loadingQuestionHeader}>
      <Text style={s.contextLabel}>{data.answer_kind === 'subject'
        ? text('ИЗБЕРИ ГО ПРЕДМЕТОТ', 'CHOOSE THE ITEM') : data.answer_kind === 'identity'
        ? text('ДА ГО ПОТВРДИМЕ МОДЕЛОТ', 'CONFIRM THE EXACT MODEL')
        : `${text('ПРАШАЊЕ', 'QUESTION')} ${data.question_number}/${data.max_questions}`}</Text>
    </View>
    <Text style={s.loadingQuestionTitle}>{localizedQuestion(data, language)}</Text>
    {choices.length > 0 && <View accessibilityRole="radiogroup" style={s.loadingQuestionChoices}>
      {choices.map(choice => <Pressable
        key={choice.value}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected === choice.value }}
        disabled={disabled}
        onPress={() => {
          setSelected(choice.value);
          setDetail('');
          onAnswer(choice.value);
        }}
        style={({ pressed }) => [
          s.loadingQuestionChoice,
          selected === choice.value && s.loadingQuestionChoiceSelected,
          pressed && s.pressed,
        ]}
      >
        <Text style={[s.loadingQuestionChoiceText, selected === choice.value && s.loadingQuestionChoiceTextSelected]}>{choice.label}</Text>
        {choice.hint && <Text style={[s.loadingQuestionChoiceHint, selected === choice.value && s.loadingQuestionChoiceTextSelected]}>{choice.hint}</Text>}
      </Pressable>)}
    </View>}
    {data.answer_kind === 'identity' && <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={() => onAnswer(text('Не знам', "I don't know"))}
      style={({ pressed }) => [s.unknownAnswer, pressed && s.pressed]}
    >
      <Text style={s.unknownAnswerText}>{text('Не знам — продолжи без модел', "I don't know — continue without a model")}</Text>
    </Pressable>}
    {acceptsText && data.answer_kind !== 'subject' && <FreeAnswer
      compact
      disabled={disabled}
      value={detail}
      onChange={value => { setDetail(value); if (value) setSelected(undefined); }}
      onSubmit={() => detail.trim() && onAnswer(detail.trim())}
      placeholder={data.answer_kind === 'identity'
        ? text('Внеси го точниот модел', 'Enter the exact model')
        : text('Или напиши краток одговор', 'Or write a short answer')}
    />}
    {data.allows_photo && onDetailPhoto && <Button
      label={text('Фотографирај го деталот', 'Photograph the detail')}
      secondary
      disabled={disabled}
      onPress={onDetailPhoto}
    />}
  </View>;
}

const routes: Record<ResultAction, { title: [string, string]; note: [string, string]; color: string }> = {
  sell: { title: ['Продади', 'Sell'], note: ['Подготви оглас и постави цена според споредливите понуди.', 'Create a listing and set a price using comparable offers.'], color: colors.lime },
  give: { title: ['Подари', 'Give'], note: ['Предметот може да му послужи на друг наместо да стане отпад.', 'Someone else can use this item instead of it becoming waste.'], color: colors.sage },
  recycle: { title: ['Рециклирај', 'Recycle'], note: ['Однеси го во соодветен контејнер или собирно место.', 'Take it to the right bin or collection point.'], color: colors.mint },
};

export function Result({ data, photo, onReset, onOpenMap, onDiagnostics }: {
  data: ScanResult;
  photo?: string;
  onReset: () => void;
  onOpenMap: (type: WasteType) => void;
  onDiagnostics?: () => void;
}) {
  const { language, text } = useLanguage();
  const availableActions = resultActions(data.outcome, data.item.resale_plausible);
  const pipelineRecommendation = data.outcome === 'unknown' ? undefined : data.outcome;
  const recommended = pipelineRecommendation && availableActions.includes(pipelineRecommendation)
    ? pipelineRecommendation : undefined;
  const initialAction = recommended && availableActions.includes(recommended)
    ? recommended : availableActions[0];
  const [active, setActive] = useState<ResultAction>(initialAction);
  const meta = routes[active];
  const price = formatPrice(data.price, language);
  const marketplaceListings = data.marketplace_listings.length
    ? data.marketplace_listings
    : data.price.comparables.map(listing => ({ ...listing, used_for_price: true, review_status: 'accepted' as const }));
  const destinations = data.destination_options[active];
  const alternatives = availableActions.filter(action => action !== (recommended ?? active));
  const suggestedMeta = recommended ? routes[recommended] : undefined;
  const recycleType = wasteTypeForItem(data.item.category, data.item.material, data.item.item_type);
  const recycleDestinationTitle = recycleType === 'ELECTRONICS'
    ? text('ПРЕЗЕМАЊЕ Е-ОТПАД', 'E-WASTE COLLECTION')
    : recycleType === 'BATTERY'
    ? text('ПРЕЗЕМАЊЕ БАТЕРИИ', 'BATTERY COLLECTION')
    : text('СПЕЦИЈАЛИЗИРАНО ПРЕЗЕМАЊЕ', 'SPECIALIZED COLLECTION');

  useEffect(() => setActive(initialAction), [data, initialAction]);

  return <>
    <View style={s.objectRow}>
      <Thumbnail uri={photo} />
      <View style={s.flex}>
        <Eyebrow>{text('ШТО ДА НАПРАВИШ', 'WHAT TO DO')}</Eyebrow>
        <Text numberOfLines={2} style={s.resultObjectName}>{itemName(data.item, language)}</Text>
        <Text style={s.body}>{categoryName(data.item.category, language)}</Text>
      </View>
    </View>

    {recommended && suggestedMeta && <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active === recommended }}
      onPress={() => setActive(recommended)}
      style={({ pressed }) => [s.recommendation, s.resultSuggested, pressed && s.pressed]}
    >
      <Text style={s.resultKicker}>{text('ПРЕПОРАЧАНО', 'RECOMMENDED')}</Text>
      <Text style={s.routeTitle}>{suggestedMeta.title[language === 'mk' ? 0 : 1]}</Text>
      <Text style={s.reason}>{recommended === 'sell'
        ? data.price.reason || suggestedMeta.note[language === 'mk' ? 0 : 1]
        : suggestedMeta.note[language === 'mk' ? 0 : 1]}</Text>
      {recommended === 'sell' && price && <Text style={s.resultPrice}>{price}</Text>}
    </Pressable>}

    <View style={s.resultOptionsSection}>
      <Eyebrow>{recommended ? text('ДРУГИ МОЖНОСТИ', 'OTHER OPTIONS') : text('ИЗБЕРИ МОЖНОСТ', 'CHOOSE AN OPTION')}</Eyebrow>
      <View accessibilityRole="tablist" style={s.resultSwitcher}>
      {alternatives.map(action => {
        const selected = action === active;
        return <Pressable
          key={action}
          accessibilityRole="tab"
          accessibilityState={{ selected }}
          onPress={() => setActive(action)}
          style={({ pressed }) => [s.resultSwitch, selected && s.resultSwitchActive, pressed && s.pressed]}
        >
          <Text style={[s.resultSwitchText, selected && s.resultSwitchTextActive]}>{routes[action].title[language === 'mk' ? 0 : 1]}</Text>
        </Pressable>;
      })}
      </View>
    </View>

    {(!recommended || active !== recommended) && <View style={[s.recommendation, { backgroundColor: meta.color }]}>
      <Text style={s.resultKicker}>{recommended
        ? text('ДРУГА МОЖНОСТ', 'ANOTHER OPTION')
        : text('МОЖНОСТ', 'OPTION')}</Text>
      <Text style={s.routeTitle}>{meta.title[language === 'mk' ? 0 : 1]}</Text>
      <Text style={s.reason}>{active === 'sell' && price
        ? data.price.reason || meta.note[language === 'mk' ? 0 : 1]
        : meta.note[language === 'mk' ? 0 : 1]}</Text>
      {active === 'sell' && price && <Text style={s.resultPrice}>{price}</Text>}
    </View>}

    <ImpactCard report={data.impact} action={active} />

    {data.price.valuation && data.price.valuation.basis !== 'unavailable' && <View style={s.section}>
      <Eyebrow>{valuationLabel(data.price.valuation, language)}</Eyebrow>
      {price && <Text style={s.resultPrice}>{price}</Text>}
      <Text style={s.body}>{data.price.valuation.confidence === 'low'
        ? text('Ниска сигурност. Ова не е гарантирана продажна цена.', 'Low confidence. This is not a guaranteed sale price.')
        : text('Умерена сигурност. Огласените цени не се потврдени продажби.', 'Medium confidence. Asking prices are not confirmed sales.')}</Text>
      {data.price.valuation.suggested_den !== null && <Text style={s.body}>
        {text('Ориентациона цена во опсегот: ', 'Indicative price within the range: ')}
        {data.price.valuation.suggested_den.toLocaleString(language === 'mk' ? 'mk-MK' : 'en-US')} {text('ден.', 'MKD')}
      </Text>}
      {data.price.valuation.references.length > 0 && <Text style={s.small}>
        {text('Веб-извори прочитани од AI, без независна потврда на цените:', 'Web references read by AI; prices are not independently verified:')}
      </Text>}
      {data.price.valuation.references.map(ref => <Pressable key={ref.url} accessibilityRole="link"
        onPress={() => void Linking.openURL(ref.url)} style={s.comparableRow}>
        <View style={s.flex}>
          <Text style={s.cardTitle}>{ref.product}</Text>
          <Text style={s.small}>{ref.country} · {ref.sale_type} · {ref.used_for_estimate
            ? text('вклучено во AI процената', 'used in AI estimate') : text('само контекст', 'context only')}</Text>
        </View><Icon name="open-outline" size={18} />
      </Pressable>)}
    </View>}

    {active === 'sell' && data.listing && <View style={s.section}>
      <Eyebrow>{text('ПОДГОТВЕН ТЕКСТ ЗА ОГЛАС', 'LISTING COPY')}</Eyebrow>
      <View style={s.listingCard}>
        <Text selectable style={s.listingCopy}>{data.listing}</Text>
      </View>
    </View>}

    {active === 'sell' && <DestinationList
      title={text('КАДЕ ДА ГО ОБЈАВИШ', 'WHERE TO LIST IT')}
      destinations={destinations}
      emptyTitle={text('Огласот е подготвен', 'Your listing is ready')}
      emptyBody={text('Копирај го текстот и објави го на платформата што ја користиш.', 'Copy the text and publish it on the platform you use.')}
    />}

    {marketplaceListings.length > 0 && <View style={s.section}>
      <Eyebrow>{text('ОГЛАСИ ОД ПАЗАРОТ', 'MARKETPLACE LISTINGS')}</Eyebrow>
      <View style={s.stepsCard}>
        {marketplaceListings.slice(0, 5).map((listing, index) => <Pressable
          key={listing.url}
          accessibilityRole="link"
          onPress={() => void Linking.openURL(listing.url)}
          style={({ pressed }) => [s.comparableRow, index > 0 && s.divider, pressed && s.pressed]}
        >
          <View style={s.sourceChip}><Text style={s.sourceChipText}>{sourceName(listing.source)}</Text></View>
          <View style={s.flex}>
            <Text numberOfLines={2} style={s.cardTitle}>{listing.title}</Text>
            <Text style={s.listingPrice}>{listing.price_den.toLocaleString(language === 'mk' ? 'mk-MK' : 'en-US')} {text('ден.', 'MKD')}</Text>
            <Text style={s.small}>{listing.used_for_price
              ? text('Користен за процената', 'Used for the estimate')
              : text('Отвори и провери ги деталите — не е користен за цената', 'Open and verify details — not used for pricing')}</Text>
          </View>
          <Icon name="open-outline" size={18} />
        </Pressable>)}
      </View>
    </View>}

    {active === 'give' && <DestinationList
      title={text('КОЈ МОЖЕ ДА ГО ПРЕЗЕМЕ', 'WHO CAN TAKE IT')}
      destinations={destinations}
      emptyTitle={text('Договори директно предавање', 'Arrange a direct handoff')}
      emptyBody={text('Подари го директно на некого што го познаваш или договори преземање однапред.', 'Give it directly to someone you know or arrange collection in advance.')}
    />}

    {active === 'recycle' && <>
      <ResultRecycling
        itemCategory={data.item.category}
        itemMaterial={data.item.material}
        itemType={data.item.item_type}
        destinations={data.destination_options.recycle}
        onOpenMap={onOpenMap}
      />
      <DestinationList
        title={recycleDestinationTitle}
        destinations={destinations}
        emptyTitle={text('Провери ја мапата', 'Check the map')}
        emptyBody={text('Избери место според видот на отпад и отвори насоки пред да тргнеш.', 'Choose a place for the waste type and open directions before leaving.')}
      />
    </>}

    {onDiagnostics && <Button label={text('Отвори дијагностика', 'Open diagnostics')} secondary onPress={onDiagnostics} />}
    <Button label={text('Провери друг предмет', 'Check another item')} onPress={onReset} />
  </>;
}

function DestinationList({ title, destinations, emptyTitle, emptyBody }: {
  title: string;
  destinations: Destination[];
  emptyTitle: string;
  emptyBody: string;
}) {
  const { text } = useLanguage();
  return <View style={s.section}>
    <Eyebrow>{title}</Eyebrow>
    {destinations.length ? <View style={s.destinationList}>
      {destinations.map((place, index) => <View key={place.id} style={[s.destinationDetails, index > 0 && s.divider]}>
        <View style={s.destinationHeading}>
          <Text style={[s.cardTitle, s.flex]}>{place.name}</Text>
          <Text style={[s.destinationStatus, place.verified && s.destinationStatusVerified]}>
            {place.verified ? text('ПОТВРДЕНО', 'VERIFIED') : text('ЈАВИ СЕ ПРВО', 'CALL FIRST')}
          </Text>
        </View>
        {!!place.address && <Text selectable style={s.destinationAddress}>{place.address}</Text>}
        <View style={s.destinationActions}>
          {!!place.phone && <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${text('Јави се во', 'Call')} ${place.name}`}
            onPress={() => openDestination(null, place.phone)}
            style={({ pressed }) => [s.destinationAction, pressed && s.pressed]}
          >
            <Icon name="call-outline" size={17} />
            <Text selectable style={s.destinationActionText}>{place.phone}</Text>
          </Pressable>}
          {!!place.url && <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${text('Отвори', 'Open')} ${place.name}`}
            onPress={() => openDestination(place.url, null)}
            style={({ pressed }) => [s.destinationAction, pressed && s.pressed]}
          >
            <Icon name="open-outline" size={17} />
            <Text style={s.destinationActionText}>{text('Повеќе', 'More')}</Text>
          </Pressable>}
        </View>
      </View>)}
    </View> : <View style={s.resultEmptyState}>
      <Text style={s.resultEmptyTitle}>{emptyTitle}</Text>
      <Text style={s.small}>{emptyBody}</Text>
    </View>}
  </View>;
}

function Notices({ notices }: { notices: PipelineNotice[] }) {
  const visible = notices.filter(notice => notice.error !== 'offline');
  if (!visible.length) return null;
  return <View style={s.noticeStack} accessibilityLiveRegion="polite">
    {visible.map(notice => <View key={notice.error} style={s.notice}>
      <Icon name="information-circle-outline" size={21} />
      <Text style={[s.body, s.flex]}>{notice.message}</Text>
    </View>)}
  </View>;
}

function formatPrice(price: ScanResult['price'], language: Language) {
  if (price.kind === 'unknown' || price.low_den === null) return undefined;
  const locale = language === 'mk' ? 'mk-MK' : 'en-US';
  const currency = language === 'mk' ? 'ден.' : 'MKD';
  const low = price.low_den.toLocaleString(locale);
  const high = price.high_den?.toLocaleString(locale);
  return price.high_den === null || price.high_den === price.low_den ? `${low} ${currency}` : `${low}–${high} ${currency}`;
}

function sourceName(source: string) {
  return ({ pazar3: 'Pazar3', reklama5: 'Reklama5', 'ebay-de': 'eBay.de' } as Record<string, string>)[source] || source;
}

function openDestination(url: string | null, phone: string | null) {
  const target = url || (phone ? `tel:${phone}` : undefined);
  if (target) void Linking.openURL(target);
}

function LoadingDots() {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(Animated.timing(pulse, {
      toValue: 1,
      duration: 1180,
      easing: Easing.linear,
      isInteraction: false,
      useNativeDriver: true,
    }));
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  return <View accessibilityLabel="Loading" style={s.busyDots}>
    {[0, 1, 2].map(index => {
      const start = 0.08 + index * 0.14;
      const inputRange = [0, start, start + 0.08, start + 0.16, 1];
      return <Animated.View key={index} style={[
        s.busyDot,
        {
          opacity: pulse.interpolate({ inputRange, outputRange: [0.38, 0.38, 1, 0.38, 0.38] }),
          transform: [
            { translateY: pulse.interpolate({ inputRange, outputRange: [0, 0, -5, 0, 0] }) },
            { scale: pulse.interpolate({ inputRange, outputRange: [1, 1, 1.18, 1, 1] }) },
          ],
        },
      ]} />;
    })}
  </View>;
}

export function Busy({ ready, question, onAnswer, onDetailPhoto, onCancel, onComplete, trace, onDiagnostics }: {
  ready: boolean;
  question?: ScanQuestion;
  onAnswer: (answer: string) => void;
  onDetailPhoto?: () => void;
  onCancel: () => void;
  onComplete: () => void;
  trace?: PipelineTrace;
  onDiagnostics?: () => void;
}) {
  const { language, text } = useLanguage();
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fill = useRef(new Animated.Value(0)).current;
  const wobble = useRef(new Animated.Value(0)).current;
  const questionSlide = useRef(new Animated.Value(1)).current;
  const fillAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const fillValue = useRef(0);
  const completeCallback = useRef(onComplete);
  const didComplete = useRef(false);
  const hadQuestion = useRef(false);
  const [initialPause] = useState(() => questionPauseTarget());
  const [initialDuration] = useState(() => 9800 + Math.round(Math.random() * 3600));
  const [percent, setPercent] = useState(0);
  const [questionAnchor, setQuestionAnchor] = useState(initialPause);
  const [questionHeight, setQuestionHeight] = useState(0);
  const [displayedQuestion, setDisplayedQuestion] = useState<ScanQuestion>();
  const [questionSubmitting, setQuestionSubmitting] = useState(false);

  useEffect(() => { completeCallback.current = onComplete; }, [onComplete]);

  useEffect(() => {
    const listener = fill.addListener(({ value }) => {
      fillValue.current = value;
      setPercent(Math.min(99, Math.floor(value * 100)));
    });
    fillAnimation.current = Animated.timing(fill, {
      toValue: initialPause,
      duration: initialDuration,
      easing: Easing.bezier(0.32, 0.05, 0.28, 1),
      useNativeDriver: true,
    });
    const wobbleAnimation = Animated.loop(Animated.sequence([
      Animated.timing(wobble, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(wobble, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));

    fillAnimation.current.start();
    wobbleAnimation.start();
    return () => {
      fill.removeListener(listener);
      fillAnimation.current?.stop();
      wobbleAnimation.stop();
    };
  }, [fill, initialDuration, initialPause, wobble]);

  useEffect(() => {
    if (question) {
      hadQuestion.current = true;
      setDisplayedQuestion(question);
      setQuestionSubmitting(false);
      fillAnimation.current?.stop();
      questionSlide.setValue(1);
      const target = Math.max(fillValue.current, initialPause);
      setQuestionAnchor(target);
      const settle = Animated.timing(fill, {
        toValue: target,
        duration: Math.max(240, Math.min(1100, (target - fillValue.current) * 3600)),
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      });
      fillAnimation.current = settle;
      const reveal = Animated.sequence([
        settle,
        Animated.spring(questionSlide, {
          toValue: 0,
          damping: 20,
          stiffness: 210,
          mass: 0.78,
          useNativeDriver: true,
        }),
      ]);
      reveal.start();
      return () => reveal.stop();
    }

    if (!hadQuestion.current) return;
    Animated.timing(questionSlide, {
      toValue: 1,
      duration: 220,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setDisplayedQuestion(undefined);
    });
    fillAnimation.current?.stop();
    const target = continuationFillTarget(fillValue.current);
    const continuation = Animated.timing(fill, {
      toValue: target,
      duration: Math.max(3600, (target - fillValue.current) * 18000 + Math.random() * 1600),
      easing: Easing.bezier(0.32, 0.05, 0.28, 1),
      useNativeDriver: true,
    });
    fillAnimation.current = continuation;
    continuation.start();
  }, [fill, initialPause, question, questionSlide]);

  useEffect(() => {
    if (!ready || didComplete.current) return;
    fillAnimation.current?.stop();
    const remaining = Math.max(0, 1 - fillValue.current);
    const completion = Animated.timing(fill, {
      toValue: 1,
      duration: Math.max(220, Math.min(850, remaining * 1000)),
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    fillAnimation.current = completion;
    completion.start(({ finished }) => {
      if (!finished || didComplete.current) return;
      didComplete.current = true;
      fillValue.current = 1;
      setPercent(100);
      completeCallback.current();
    });
    return () => completion.stop();
  }, [fill, ready]);

  const fillY = fill.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });
  const waveX = wobble.interpolate({ inputRange: [0, 1], outputRange: [-8, 8] });
  const waveY = wobble.interpolate({ inputRange: [0, 1], outputRange: [-2, 2] });
  const safeQuestionTop = insets.top + 12;
  const desiredQuestionTop = height * (1 - questionAnchor) - questionHeight - 6;
  const lowestQuestionTop = Math.max(safeQuestionTop, height - insets.bottom - questionHeight - 118);
  const questionTop = questionHeight > 0
    ? Math.min(lowestQuestionTop, Math.max(safeQuestionTop, desiredQuestionTop))
    : safeQuestionTop;
  const currentEvent = trace?.events[trace.events.length - 1];
  const shownPercent = ready ? 100 : percent;
  const status = displayedQuestion
    ? text('Одговори за да продолжиме', 'Answer to continue')
    : (currentEvent && liveStageLabel(currentEvent.name, currentEvent.label, language))
      || (shownPercent < 35 ? text('Ја разгледуваме фотографијата', 'Reviewing the photo')
      : shownPercent < 72 ? text('Ги споредуваме можностите', 'Comparing the options')
        : text('Го подготвуваме следниот чекор', 'Preparing the next step'));

  return <View style={s.busyScreen}>
    <Animated.View style={[s.liquidLayer, { height: height + 64, transform: [{ translateY: fillY }] }]}>
      <Animated.View style={[s.waterSurface, { transform: [{ translateX: waveX }, { translateY: waveY }] }]}>
        <Svg width="100%" height="64" viewBox="0 0 720 64" preserveAspectRatio="none">
          <Path
            d="M0 33 C88 26 151 38 240 32 C328 26 395 37 480 31 C568 25 639 36 720 30 L720 64 L0 64 Z"
            fill={colors.lime}
          />
        </Svg>
      </Animated.View>
    </Animated.View>

    {displayedQuestion && <Animated.View
      onLayout={event => {
        const next = Math.ceil(event.nativeEvent.layout.height);
        if (Math.abs(next - questionHeight) > 1) setQuestionHeight(next);
      }}
      style={[
        s.loadingQuestionWrap,
        {
          top: questionTop,
          transform: [{ translateX: questionSlide.interpolate({ inputRange: [0, 1], outputRange: [0, width + 36] }) }],
        },
      ]}
    >
      <LoadingQuestionCard
        key={`${displayedQuestion.scan_id}-${displayedQuestion.question_number}-${displayedQuestion.answer_kind}`}
        data={displayedQuestion}
        disabled={questionSubmitting}
        onDetailPhoto={onDetailPhoto}
        onAnswer={answer => {
          setQuestionSubmitting(true);
          onAnswer(answer);
        }}
      />
    </Animated.View>}

    <Pressable accessibilityRole="button" accessibilityLabel={text('Откажи', 'Cancel')} onPress={onCancel} style={({ pressed }) => [s.busyClose, { top: insets.top + 8 }, pressed && s.pressed]}>
      <Icon name="close" size={22} />
    </Pressable>

    {!displayedQuestion && <View style={s.busyReadout} pointerEvents="none">
      <Text style={s.busyPercent} accessibilityLiveRegion="polite">{shownPercent}%</Text>
    </View>}

    <View style={[s.busyFooter, { bottom: insets.bottom + 28 }]} pointerEvents="none">
      <Text style={s.busyAiLabel}>{text('АНАЛИЗИРАМЕ СО AI', 'ANALYZING WITH AI')}</Text>
      <Text style={s.busyStatus}>{status}</Text>
      <LoadingDots />
    </View>
    {onDiagnostics && <Pressable
      accessibilityRole="button"
      accessibilityLabel={text('Отвори дијагностика', 'Open diagnostics')}
      onPress={onDiagnostics}
      style={({ pressed }) => [s.busyDebug, { top: insets.top + 8 }, pressed && s.pressed]}
    >
      <Icon name="bug-outline" size={20} />
      <Text style={s.busyDebugText}>{text('Дијагностика', 'Diagnostics')}</Text>
    </Pressable>}
  </View>;
}

export function ErrorScreen({ message, photo, onPhoto, onReset, disabled, onSettings, onDiagnostics }: {
  message: string;
  photo?: string;
  onPhoto: () => void;
  onReset: () => void;
  disabled: boolean;
  onSettings?: () => void;
  onDiagnostics?: () => void;
}) {
  const { text } = useLanguage();
  return <View style={s.errorScreen}>
    <View style={s.stateTopBar}>
      <Pressable accessibilityRole="button" accessibilityLabel={text('Затвори', 'Close')} onPress={onReset} style={({ pressed }) => [s.iconButton, pressed && s.pressed]}>
        <Icon name="close" size={23} />
      </Pressable>
    </View>

    <View style={s.errorContent}>
      {photo ? <View style={s.photoErrorArt}>
        <Thumbnail uri={photo} large />
        <View style={s.photoErrorBadge}><Icon name="refresh" size={25} color={colors.canvas} /></View>
      </View> : <View style={s.errorArt}>
        <View style={s.errorBlobBack} />
        <View style={s.errorBlobFront}><Icon name="camera-outline" size={48} /></View>
        <View style={s.errorSpark}><Icon name="sparkles" size={21} /></View>
      </View>}

      <Text style={s.errorTitle}>{text('Не успеавме да провериме', 'We could not complete the check')}</Text>
      <Text accessibilityRole="alert" style={[s.body, s.centerText]}>{message}</Text>
    </View>

    <View style={s.stateActions}>
      <Button label={onSettings ? text('Отвори поставки', 'Open settings') : text('Пробај со друга слика', 'Try another photo')} onPress={onSettings ?? onPhoto} disabled={disabled} />
      {onSettings && <Button label={text('Избери друга слика', 'Choose another photo')} secondary onPress={onPhoto} disabled={disabled} />}
      {onDiagnostics && <Button label={text('Отвори дијагностика', 'Open diagnostics')} secondary onPress={onDiagnostics} />}
      <Pressable accessibilityRole="button" onPress={onReset} style={({ pressed }) => [s.textButton, pressed && s.pressed]}>
        <Text style={s.textButtonLabel}>{text('Назад на почетна', 'Back to home')}</Text>
      </Pressable>
    </View>
  </View>;
}
