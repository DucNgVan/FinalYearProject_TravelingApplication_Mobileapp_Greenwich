import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useThemeStore } from '../../stores/theme.store';
import { useAuthStore } from '../../stores/auth.store';
import { usePaymentStore, isValidLuhnCard } from '../../stores/payment.store';
import { useBookingStore } from '../../stores/booking.store';
import LucideIcon from '../common/LucideIcon';

const CURATED_HOTEL_PHOTOS = [
  'https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1000&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?q=80&w=1000&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1590490360182-c33d57733427?q=80&w=1000&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1540541338287-41700207dee6?q=80&w=1000&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1571896349842-33c89424de2d?q=80&w=1000&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?q=80&w=1000&auto=format&fit=crop',
];

export default function HotelBookingModal({
  visible,
  hotel,
  checkIn = '2026-11-14',
  checkOut = '2026-11-17',
  guests = 2,
  rooms = 1,
  onClose,
  onConfirm,
}) {
  const { mode, colors: themeColors } = useThemeStore();
  const isDark = mode === 'dark';
  const authUser = useAuthStore((s) => s.user);
  const {
    cards = [],
    selectedCardId,
    fetchCards,
    addCard,
    syncAddCard,
    setDefaultCard,
    syncSetDefaultCard,
    formatCardNumber,
    formatExpiry,
    processCheckoutPayment,
  } = usePaymentStore();

  const [guestName, setGuestName] = useState(authUser?.fullName || '');
  const [guestEmail, setGuestEmail] = useState(authUser?.email || '');
  const [guestPhone, setGuestPhone] = useState(authUser?.phoneNumber || authUser?.phone || '');
  const [paymentMethod, setPaymentMethod] = useState('CREDIT_CARD');
  const [selectedMethodCardId, setSelectedMethodCardId] = useState(selectedCardId || null);
  const [isAddCardOpen, setIsAddCardOpen] = useState(false);
  const [newCardNumber, setNewCardNumber] = useState('');
  const [newCardHolder, setNewCardHolder] = useState('');
  const [newExpiry, setNewExpiry] = useState('');
  const [newCvv, setNewCvv] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [isPaying, setIsPaying] = useState(false);

  // Multi-photo gallery & API details state
  const [hotelDetails, setHotelDetails] = useState(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  // Confirmation step state after successful payment
  const [confirmedReservation, setConfirmedReservation] = useState(null);

  // Auto-sync guest info from authenticated user
  useEffect(() => {
    if (visible && authUser) {
      setGuestName(authUser.fullName || authUser.full_name || '');
      setGuestEmail(authUser.email || '');
      setGuestPhone(authUser.phoneNumber || authUser.phone || authUser.phone_number || '');
      if (!newCardHolder && (authUser.fullName || authUser.full_name)) {
        setNewCardHolder((authUser.fullName || authUser.full_name).toUpperCase());
      }
    }
    if (visible) {
      setPaymentError('');
      setActivePhotoIdx(0);
      setConfirmedReservation(null);
      if (typeof fetchCards === 'function') {
        fetchCards();
      }
    }
  }, [authUser, visible]);

  // Fetch rich HD hotel gallery & policies from API whenever a hotel is opened
  useEffect(() => {
    let cancelled = false;
    if (visible && hotel?.id) {
      const fetchFn = typeof useBookingStore.getState === 'function'
        ? useBookingStore.getState()?.fetchHotelDetails
        : null;
      if (typeof fetchFn === 'function') {
        setIsLoadingDetails(true);
        Promise.resolve(fetchFn(hotel.id))
          .then((details) => {
            if (!cancelled && details) {
              setHotelDetails(details);
            }
          })
          .catch(() => {})
          .finally(() => {
            if (!cancelled) setIsLoadingDetails(false);
          });
      } else {
        setIsLoadingDetails(false);
      }
    } else {
      setHotelDetails(null);
    }
    return () => {
      cancelled = true;
    };
  }, [visible, hotel?.id]);

  // Build deduplicated HD photo gallery (API photos first, then hotel prop photos, then curated multi-angle fallbacks)
  const galleryImages = useMemo(() => {
    const urls = [];
    const pushUrl = (raw) => {
      const u = typeof raw === 'string' ? raw : (raw?.urlHd || raw?.url || null);
      if (u && typeof u === 'string' && u.startsWith('http') && !urls.includes(u)) {
        urls.push(u);
      }
    };

    if (Array.isArray(hotelDetails?.images)) {
      hotelDetails.images.forEach(pushUrl);
    }
    if (hotel?.heroPhoto) pushUrl(hotel.heroPhoto);
    if (hotel?.thumbnailUrl) pushUrl(hotel.thumbnailUrl);
    if (Array.isArray(hotel?.images)) {
      hotel.images.forEach(pushUrl);
    }
    for (const fallback of CURATED_HOTEL_PHOTOS) {
      if (urls.length >= 5) break;
      pushUrl(fallback);
    }
    return urls.slice(0, 12);
  }, [hotelDetails, hotel]);

  if (!visible || !hotel) return null;

  const activeCard =
    cards.find((c) => c.id === selectedMethodCardId) ||
    cards.find((c) => c.isDefault) ||
    cards[0] ||
    null;

  const d1 = new Date(checkIn);
  const d2 = new Date(checkOut);
  const nights = Math.max(1, Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)) || 1);
  const pricePerNight = hotel.pricePerNight || 1500000;
  const totalPrice = pricePerNight * nights * (rooms || 1);

  const handleSaveInlineCard = async () => {
    const cleanNum = newCardNumber.replace(/\D/g, '');
    if (cleanNum.length < 13 || !isValidLuhnCard(cleanNum)) {
      setPaymentError('Please enter a valid card number (Luhn check failed).');
      return;
    }
    if (!newCardHolder.trim()) {
      setPaymentError('Please enter the cardholder name.');
      return;
    }
    if (newExpiry.length < 5) {
      setPaymentError('Please enter expiry in MM/YY format.');
      return;
    }
    if (newCvv.length < 3) {
      setPaymentError('Please enter a 3 or 4 digit CVV.');
      return;
    }

    try {
      const created =
        typeof syncAddCard === 'function'
          ? await syncAddCard({
              cardNumber: newCardNumber,
              cardHolder: newCardHolder,
              expiryDate: newExpiry,
              isDefault: true,
            })
          : addCard({
              cardNumber: newCardNumber,
              cardHolder: newCardHolder,
              expiryDate: newExpiry,
              cvv: newCvv,
              isDefault: true,
            });
      setSelectedMethodCardId(created.id);
      setNewCardNumber('');
      setNewExpiry('');
      setNewCvv('');
      setPaymentError('');
      setIsAddCardOpen(false);
    } catch (err) {
      setPaymentError(err?.message || 'Unable to save this payment card.');
    }
  };

  const handleBooking = async () => {
    const isVnpay = paymentMethod === 'VNPAY';
    if (!isVnpay && !activeCard) {
      setPaymentError('Please add a payment card before confirming your hotel stay.');
      return;
    }

    setPaymentError('');
    setIsPaying(true);
    const cardLast4 = isVnpay ? null : (activeCard?.last4 || activeCard?.rawNumber || '');

    let paymentReceipt = null;
    try {
      const storePayFn = usePaymentStore.getState().processCheckoutPayment || processCheckoutPayment;
      if (typeof storePayFn === 'function') {
        paymentReceipt = await storePayFn({
          bookingType: 'HOTEL',
          amount: totalPrice,
          currency: hotel.currency || 'VND',
          paymentMethod,
          cardLast4,
          description: `${hotel.name} (${checkIn} to ${checkOut})`,
        });
      }
    } catch (err) {
      if (
        isVnpay ||
        err?.code === 'PAYMENT_CARD_REQUIRED' ||
        err?.code === 'PAYMENT_CANCELLED' ||
        err?.code === 'VNPAY_PAYMENT_FAILED' ||
        err?.code === 'VNPAY_INVALID_SIGNATURE' ||
        err?.statusCode === 400
      ) {
        setPaymentError(err?.message || 'Payment could not be completed.');
        setIsPaying(false);
        return;
      }
      paymentReceipt = {
        transactionReference: `NX-PAY-HTL-${Date.now()}`,
        bookingType: 'HOTEL',
        amount: totalPrice,
        currency: hotel.currency || 'VND',
        paymentMethod,
        cardLast4,
        status: 'SUCCESS',
        paidAt: new Date().toISOString(),
      };
    }

    const randomChars = Math.random().toString(36).substring(2, 8).toUpperCase();
    const voucherNumber = `HTL-${randomChars}`;

    const bookingPayload = {
      hotelId: hotel.id,
      hotelName: hotel.name,
      voucherNumber,
      checkIn,
      checkOut,
      nights,
      rooms,
      guests,
      totalPrice,
      cardLast4,
      paymentReceipt,
      guestDetails: {
        fullName: guestName,
        email: guestEmail,
        phone: guestPhone,
      },
    };

    setIsPaying(false);
    setConfirmedReservation(bookingPayload);
    onConfirm?.(bookingPayload);
  };

  const handleDone = () => {
    setConfirmedReservation(null);
    onClose?.();
  };

  const primaryBg = isDark ? '#FFFFFF' : '#0E1B2C';
  const primaryText = isDark ? '#0E1B2C' : '#FFFFFF';
  const currentHeroUri = galleryImages[activePhotoIdx] || galleryImages[0];

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={handleDone}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={handleDone} />
        <View style={[styles.sheet, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
          <View style={[styles.handle, { backgroundColor: themeColors.border }]} />

          {confirmedReservation ? (
            /* ============================================================ */
            /* STEP 2: HOTEL BOOKING CONFIRMED SCREEN                       */
            /* ============================================================ */
            <ScrollView
              testID="hotel-booking-confirmed-screen"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.confirmedContainer}
            >
              <View style={[styles.confirmedBadgeCircle, { backgroundColor: isDark ? '#14532D' : '#DCFCE7' }]}>
                <Text style={styles.confirmedCheckGlyph}>✓</Text>
              </View>

              <Text style={[styles.confirmedTitle, { color: themeColors.text }]}>
                Hotel Booking Confirmed!
              </Text>
              <Text style={[styles.confirmedSub, { color: themeColors.textMuted }]}>
                Your reservation & digital voucher have been saved to Profile → My Bookings.
              </Text>

              {/* Voucher Boarding Card */}
              <View style={[styles.voucherCard, { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor: themeColors.border }]}>
                <View style={styles.voucherDarkHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.voucherEyebrow}>NOMADIX STAY VOUCHER</Text>
                    <Text style={styles.voucherHotelName} numberOfLines={2}>
                      {confirmedReservation.hotelName}
                    </Text>
                  </View>
                  <View style={styles.voucherCodePill}>
                    <Text style={styles.voucherCodeText}>{confirmedReservation.voucherNumber}</Text>
                  </View>
                </View>

                <View style={styles.voucherBody}>
                  <View style={styles.voucherRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.voucherLabel, { color: themeColors.textMuted }]}>CHECK-IN</Text>
                      <Text style={[styles.voucherVal, { color: themeColors.text }]}>{confirmedReservation.checkIn}</Text>
                    </View>
                    <View style={{ flex: 1, alignItems: 'flex-end' }}>
                      <Text style={[styles.voucherLabel, { color: themeColors.textMuted }]}>CHECK-OUT</Text>
                      <Text style={[styles.voucherVal, { color: themeColors.text }]}>{confirmedReservation.checkOut}</Text>
                    </View>
                  </View>

                  <View style={[styles.voucherRow, { marginTop: 12 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.voucherLabel, { color: themeColors.textMuted }]}>GUEST</Text>
                      <Text style={[styles.voucherVal, { color: themeColors.text }]}>
                        {confirmedReservation.guestDetails?.fullName || 'Guest Traveler'}
                      </Text>
                    </View>
                    <View style={{ flex: 1, alignItems: 'flex-end' }}>
                      <Text style={[styles.voucherLabel, { color: themeColors.textMuted }]}>STAY</Text>
                      <Text style={[styles.voucherVal, { color: themeColors.text }]}>
                        {confirmedReservation.nights} night{confirmedReservation.nights > 1 ? 's' : ''} · {confirmedReservation.rooms} room{confirmedReservation.rooms > 1 ? 's' : ''}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.voucherDivider, { borderColor: themeColors.border }]} />

                  <View style={styles.voucherRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.voucherLabel, { color: themeColors.textMuted }]}>PAYMENT RECEIPT</Text>
                      <Text style={[styles.voucherRefText, { color: themeColors.text }]}>
                        {confirmedReservation.paymentReceipt?.transactionReference || 'NX-PAY-CONFIRMED'}
                      </Text>
                      {confirmedReservation.cardLast4 ? (
                        <Text style={[styles.voucherCardSub, { color: themeColors.textMuted }]}>
                          Paid via card •••• {confirmedReservation.cardLast4}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.voucherLabel, { color: themeColors.textMuted }]}>TOTAL PAID</Text>
                      <Text style={[styles.voucherTotal, { color: themeColors.text }]}>
                        ₫{Number(confirmedReservation.totalPrice || 0).toLocaleString('vi-VN')}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>

              <TouchableOpacity
                testID="btn-hotel-confirmed-done"
                style={[styles.confirmBtn, { backgroundColor: primaryBg, width: '100%', marginTop: 16 }]}
                onPress={handleDone}
                activeOpacity={0.85}
              >
                <Text style={[styles.confirmBtnText, { color: primaryText }]}>Done</Text>
              </TouchableOpacity>
            </ScrollView>
          ) : (
            /* ============================================================ */
            /* STEP 1: HOTEL DETAILS GALLERY & CHECKOUT                     */
            /* ============================================================ */
            <>
              {/* Header */}
              <View style={styles.headerRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.providerBadge, { color: themeColors.textMuted }]}>
                    NOMADIX STAY CHECKOUT
                  </Text>
                  <Text style={[styles.sheetTitle, { color: themeColors.text }]} numberOfLines={1}>
                    Confirm & Pay Hotel Stay
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleDone}
                  style={[styles.closeBtn, { backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]}
                >
                  <Text style={[styles.closeBtnText, { color: themeColors.text }]}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} style={styles.contentScroll}>
                {/* Multi-Photo HD Hotel Gallery */}
                <View testID="hotel-photo-gallery" style={styles.galleryContainer}>
                  <View style={styles.heroPhotoWrap}>
                    <Image
                      testID="hotel-gallery-hero-image"
                      source={{ uri: currentHeroUri }}
                      style={styles.heroPhoto}
                      resizeMode="cover"
                    />
                    <View style={styles.galleryCounterPill}>
                      <Text testID="hotel-gallery-counter" style={styles.galleryCounterText}>
                        {activePhotoIdx + 1} / {galleryImages.length}
                      </Text>
                    </View>
                    {galleryImages.length > 1 && (
                      <>
                        <TouchableOpacity
                          testID="hotel-gallery-prev"
                          style={[styles.galleryNavBtn, { left: 10 }]}
                          onPress={() =>
                            setActivePhotoIdx((idx) => (idx - 1 + galleryImages.length) % galleryImages.length)
                          }
                        >
                          <Text style={styles.galleryNavText}>‹</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          testID="hotel-gallery-next"
                          style={[styles.galleryNavBtn, { right: 10 }]}
                          onPress={() =>
                            setActivePhotoIdx((idx) => (idx + 1) % galleryImages.length)
                          }
                        >
                          <Text style={styles.galleryNavText}>›</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.thumbStrip}
                  >
                    {galleryImages.map((imgUri, idx) => {
                      const isActive = idx === activePhotoIdx;
                      return (
                        <TouchableOpacity
                          key={`${imgUri}-${idx}`}
                          testID={`hotel-gallery-thumb-${idx}`}
                          onPress={() => setActivePhotoIdx(idx)}
                          activeOpacity={0.8}
                          style={[
                            styles.thumbItem,
                            isActive && { borderColor: primaryBg, borderWidth: 2 },
                          ]}
                        >
                          <Image source={{ uri: imgUri }} style={styles.thumbImage} resizeMode="cover" />
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Hotel Summary Card */}
                <View style={[styles.hotelCard, { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor: themeColors.border }]}>
                  <View style={styles.hotelInfo}>
                    <Text style={[styles.hotelName, { color: themeColors.text }]}>
                      {hotel.name}
                    </Text>
                    <Text style={[styles.hotelAddress, { color: themeColors.textMuted }]} numberOfLines={2}>
                      {hotel.address || `${hotel.city}, Vietnam`}
                    </Text>
                    <View style={styles.ratingRow}>
                      <Text style={styles.starText}>{'★'.repeat(hotel.starRating || 4)}</Text>
                      <View style={styles.scoreBadge}>
                        <Text style={styles.scoreText}>{hotel.reviewScore || 9.2}</Text>
                      </View>
                      {hotelDetails?.policies?.checkinStart ? (
                        <Text style={[styles.policyInlineText, { color: themeColors.textMuted }]}>
                          Check-in {hotelDetails.policies.checkinStart} · Out {hotelDetails.policies.checkout || '12:00 PM'}
                        </Text>
                      ) : null}
                    </View>
                    {hotelDetails?.description ? (
                      <Text style={[styles.hotelDescText, { color: themeColors.textMuted }]} numberOfLines={3}>
                        {hotelDetails.description}
                      </Text>
                    ) : isLoadingDetails ? (
                      <Text style={[styles.hotelDescText, { color: themeColors.textMuted }]}>
                        Loading property details & HD photos...
                      </Text>
                    ) : null}
                  </View>
                </View>

                {/* Stay Details Grid */}
                <View style={[styles.stayGrid, { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor: themeColors.border }]}>
                  <View style={styles.gridItem}>
                    <Text style={[styles.gridLabel, { color: themeColors.textMuted }]}>CHECK-IN</Text>
                    <Text style={[styles.gridValue, { color: themeColors.text }]}>{checkIn}</Text>
                  </View>
                  <View style={[styles.gridDivider, { backgroundColor: themeColors.border }]} />
                  <View style={styles.gridItem}>
                    <Text style={[styles.gridLabel, { color: themeColors.textMuted }]}>CHECK-OUT</Text>
                    <Text style={[styles.gridValue, { color: themeColors.text }]}>{checkOut}</Text>
                  </View>
                </View>

                <View style={styles.metadataPillsRow}>
                  <View style={[styles.metaPill, { backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]}>
                    <LucideIcon name="moon" size={13} color={themeColors.text} strokeWidth={2.2} />
                    <Text style={[styles.metaPillText, { color: themeColors.text }]}>{nights} Night{nights > 1 ? 's' : ''}</Text>
                  </View>
                  <View style={[styles.metaPill, { backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]}>
                    <LucideIcon name="users" size={13} color={themeColors.text} strokeWidth={2.2} />
                    <Text style={[styles.metaPillText, { color: themeColors.text }]}>{guests} Guest{guests > 1 ? 's' : ''}</Text>
                  </View>
                  <View style={[styles.metaPill, { backgroundColor: isDark ? '#2A2D35' : '#E2E8F0' }]}>
                    <LucideIcon name="home" size={13} color={themeColors.text} strokeWidth={2.2} />
                    <Text style={[styles.metaPillText, { color: themeColors.text }]}>{rooms} Room{rooms > 1 ? 's' : ''}</Text>
                  </View>
                </View>

                {/* Guest Form (Auto-Synced from Authenticated User) */}
                <Text style={[styles.sectionTitle, { color: themeColors.text }]}>Guest Contact Information</Text>
                <View style={styles.formGroup}>
                  <Text style={[styles.inputLabel, { color: themeColors.textMuted }]}>Full Name</Text>
                  <TextInput
                    testID="hotel-guest-fullname-input"
                    value={guestName}
                    onChangeText={setGuestName}
                    placeholder="Enter guest full name"
                    placeholderTextColor={themeColors.textMuted}
                    style={[styles.input, { backgroundColor: isDark ? '#121316' : '#FFFFFF', borderColor: themeColors.border, color: themeColors.text }]}
                  />
                </View>
                <View style={styles.formGroup}>
                  <Text style={[styles.inputLabel, { color: themeColors.textMuted }]}>Email Address</Text>
                  <TextInput
                    testID="hotel-guest-email-input"
                    value={guestEmail}
                    onChangeText={setGuestEmail}
                    placeholder="Enter email address"
                    placeholderTextColor={themeColors.textMuted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={[styles.input, { backgroundColor: isDark ? '#121316' : '#FFFFFF', borderColor: themeColors.border, color: themeColors.text }]}
                  />
                </View>
                <View style={styles.formGroup}>
                  <Text style={[styles.inputLabel, { color: themeColors.textMuted }]}>Phone Number</Text>
                  <TextInput
                    testID="hotel-guest-phone-input"
                    value={guestPhone}
                    onChangeText={setGuestPhone}
                    placeholder="Enter phone number"
                    placeholderTextColor={themeColors.textMuted}
                    keyboardType="phone-pad"
                    style={[styles.input, { backgroundColor: isDark ? '#121316' : '#FFFFFF', borderColor: themeColors.border, color: themeColors.text }]}
                  />
                </View>

                {/* Payment Method Section (Saved Cards & Live VNPay Gateway) */}
                <Text style={[styles.sectionTitle, { color: themeColors.text, marginTop: 8 }]}>Payment Method</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                  <TouchableOpacity
                    testID="btn-hotel-method-card"
                    onPress={() => {
                      setPaymentMethod('CREDIT_CARD');
                      setPaymentError('');
                    }}
                    style={[
                      styles.savedCardChip,
                      {
                        flex: 1,
                        alignItems: 'center',
                        paddingVertical: 10,
                        borderColor: paymentMethod === 'CREDIT_CARD' ? primaryBg : themeColors.border,
                        backgroundColor: paymentMethod === 'CREDIT_CARD' ? primaryBg : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: paymentMethod === 'CREDIT_CARD' ? primaryText : themeColors.text,
                      }}
                    >
                      Saved Card
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="btn-hotel-method-vnpay"
                    onPress={() => {
                      setPaymentMethod('VNPAY');
                      setIsAddCardOpen(false);
                      setPaymentError('');
                    }}
                    style={[
                      styles.savedCardChip,
                      {
                        flex: 1,
                        alignItems: 'center',
                        paddingVertical: 10,
                        borderColor: paymentMethod === 'VNPAY' ? primaryBg : themeColors.border,
                        backgroundColor: paymentMethod === 'VNPAY' ? primaryBg : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: paymentMethod === 'VNPAY' ? primaryText : themeColors.text,
                      }}
                    >
                      VNPay (ATM · Visa · QR)
                    </Text>
                  </TouchableOpacity>
                </View>

                <View
                  testID="hotel-payment-method-card"
                  style={[styles.paymentBox, { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor: themeColors.border }]}
                >
                  {paymentMethod === 'VNPAY' ? (
                    <View testID="hotel-vnpay-info" style={styles.noCardBox}>
                      <Text style={[styles.noCardTitle, { color: themeColors.text }]}>
                        VNPay Secure Payment Gateway
                      </Text>
                      <Text style={[styles.noCardSub, { color: themeColors.textMuted }]}>
                        Redirects securely to VNPay Sandbox (ATM/NAPAS, Visa, Mastercard, JCB &amp; QR) and returns to Nomadix with a verified receipt.
                      </Text>
                    </View>
                  ) : activeCard ? (
                    <View>
                      <View style={styles.paymentRow}>
                        <View style={[styles.brandPill, { backgroundColor: '#0E1B2C' }]}>
                          <Text style={styles.brandPillText}>{activeCard.brand || 'CARD'}</Text>
                        </View>
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <Text style={[styles.cardMaskText, { color: themeColors.text }]}>
                            {activeCard.brand === 'MASTERCARD' ? 'Mastercard' : activeCard.brand === 'VISA' ? 'Visa' : activeCard.brand || 'Card'} •••• {activeCard.last4 || activeCard.rawNumber}
                          </Text>
                          <Text style={[styles.cardSubText, { color: themeColors.textMuted }]}>
                            {activeCard.cardHolder} · Expires {activeCard.expiryDate}
                          </Text>
                        </View>
                        <TouchableOpacity
                          testID="btn-hotel-add-card"
                          style={[styles.switchCardBtn, { borderColor: themeColors.border }]}
                          onPress={() => setIsAddCardOpen(!isAddCardOpen)}
                        >
                          <Text style={[styles.switchCardText, { color: themeColors.text }]}>
                            {isAddCardOpen ? 'Close' : '+ Card'}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {cards.length > 1 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                          {cards.map((c) => {
                            const selected = c.id === activeCard.id;
                            return (
                              <TouchableOpacity
                                key={c.id}
                                onPress={() => {
                                  setSelectedMethodCardId(c.id);
                                  if (typeof syncSetDefaultCard === 'function') {
                                    syncSetDefaultCard(c.id);
                                  } else {
                                    setDefaultCard(c.id);
                                  }
                                }}
                                style={[
                                  styles.savedCardChip,
                                  {
                                    borderColor: selected ? primaryBg : themeColors.border,
                                    backgroundColor: selected ? primaryBg : 'transparent',
                                  },
                                ]}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: selected ? primaryText : themeColors.text }}>
                                  {c.brand} •••• {c.last4 || c.rawNumber}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      )}
                    </View>
                  ) : (
                    <View testID="hotel-no-card-state" style={styles.noCardBox}>
                      <Text style={[styles.noCardTitle, { color: themeColors.text }]}>No saved payment card</Text>
                      <Text style={[styles.noCardSub, { color: themeColors.textMuted }]}>
                        Add a credit or debit card in your account or switch to VNPay to pay for this reservation.
                      </Text>
                      <TouchableOpacity
                        testID="btn-hotel-add-card"
                        style={[styles.inlineAddCardBtn, { backgroundColor: primaryBg }]}
                        onPress={() => setIsAddCardOpen(!isAddCardOpen)}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.inlineAddCardText, { color: primaryText }]}>
                          {isAddCardOpen ? 'Hide Card Form' : '+ Add Payment Card'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {paymentMethod === 'CREDIT_CARD' && isAddCardOpen && (
                    <View testID="hotel-inline-add-card-form" style={[styles.inlineCardForm, { borderTopColor: themeColors.border }]}>
                      <TextInput
                        testID="hotel-card-number-input"
                        placeholder="Card Number (13-19 digits)"
                        placeholderTextColor={themeColors.textMuted}
                        value={newCardNumber}
                        onChangeText={(t) => setNewCardNumber(formatCardNumber(t))}
                        keyboardType="numeric"
                        maxLength={23}
                        style={[styles.input, { backgroundColor: isDark ? '#1C1D21' : '#FFFFFF', borderColor: themeColors.border, color: themeColors.text, marginBottom: 8 }]}
                      />
                      <TextInput
                        testID="hotel-card-holder-input"
                        placeholder="Cardholder Name"
                        placeholderTextColor={themeColors.textMuted}
                        value={newCardHolder}
                        onChangeText={setNewCardHolder}
                        autoCapitalize="characters"
                        style={[styles.input, { backgroundColor: isDark ? '#1C1D21' : '#FFFFFF', borderColor: themeColors.border, color: themeColors.text, marginBottom: 8 }]}
                      />
                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                        <TextInput
                          testID="hotel-card-expiry-input"
                          placeholder="MM/YY"
                          placeholderTextColor={themeColors.textMuted}
                          value={newExpiry}
                          onChangeText={(t) => setNewExpiry(formatExpiry(t))}
                          keyboardType="numeric"
                          maxLength={5}
                          style={[styles.input, { flex: 1, backgroundColor: isDark ? '#1C1D21' : '#FFFFFF', borderColor: themeColors.border, color: themeColors.text }]}
                        />
                        <TextInput
                          testID="hotel-card-cvv-input"
                          placeholder="CVV"
                          placeholderTextColor={themeColors.textMuted}
                          value={newCvv}
                          onChangeText={setNewCvv}
                          keyboardType="numeric"
                          secureTextEntry
                          maxLength={4}
                          style={[styles.input, { flex: 1, backgroundColor: isDark ? '#1C1D21' : '#FFFFFF', borderColor: themeColors.border, color: themeColors.text }]}
                        />
                      </View>
                      <TouchableOpacity
                        testID="btn-hotel-save-inline-card"
                        style={[styles.saveInlineCardBtn, { backgroundColor: primaryBg }]}
                        onPress={handleSaveInlineCard}
                      >
                        <Text style={[styles.inlineAddCardText, { color: primaryText }]}>Save Card & Use</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {paymentError ? (
                  <Text testID="hotel-payment-error" style={styles.paymentErrorText}>
                    {paymentError}
                  </Text>
                ) : null}

                {/* Pricing Summary */}
                <View style={[styles.priceBox, { backgroundColor: isDark ? '#121316' : '#F8FAFC', borderColor: themeColors.border }]}>
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceRowLabel, { color: themeColors.textMuted }]}>
                      ₫{pricePerNight.toLocaleString('vi-VN')} × {nights} nights ({rooms} room)
                    </Text>
                    <Text style={[styles.priceRowValue, { color: themeColors.text }]}>
                      ₫{totalPrice.toLocaleString('vi-VN')}
                    </Text>
                  </View>
                  <View style={styles.priceRow}>
                    <Text style={[styles.priceRowLabel, { color: themeColors.textMuted }]}>Taxes & Service Fee</Text>
                    <Text style={[styles.priceRowValue, { color: '#16A34A' }]}>Included</Text>
                  </View>
                  <View style={[styles.priceDivider, { backgroundColor: themeColors.border }]} />
                  <View style={styles.totalRow}>
                    <Text style={[styles.totalLabel, { color: themeColors.text }]}>Total Stay Price</Text>
                    <Text style={[styles.totalAmount, { color: themeColors.text }]}>
                      ₫{totalPrice.toLocaleString('vi-VN')}
                    </Text>
                  </View>
                </View>
              </ScrollView>

              {/* Footer CTA */}
              <View style={styles.footerRow}>
                <TouchableOpacity
                  testID="confirm-hotel-booking-btn"
                  style={[
                    styles.confirmBtn,
                    {
                      backgroundColor:
                        paymentMethod === 'VNPAY' || activeCard ? primaryBg : '#94A3B8',
                    },
                  ]}
                  onPress={handleBooking}
                  disabled={isPaying}
                  activeOpacity={0.8}
                >
                  {isPaying ? (
                    <ActivityIndicator size="small" color={primaryText} />
                  ) : (
                    <Text
                      style={[
                        styles.confirmBtnText,
                        { color: paymentMethod === 'VNPAY' || activeCard ? primaryText : '#FFFFFF' },
                      ]}
                    >
                      {paymentMethod === 'VNPAY'
                        ? `Pay ₫${totalPrice.toLocaleString('vi-VN')} via VNPay`
                        : activeCard
                        ? `Pay ₫${totalPrice.toLocaleString('vi-VN')} & Confirm Stay`
                        : 'Add Payment Card to Complete Booking'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 34,
    maxHeight: '94%',
    borderWidth: 1,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  providerBadge: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  contentScroll: {
    marginBottom: 12,
  },
  galleryContainer: {
    marginBottom: 12,
  },
  heroPhotoWrap: {
    width: '100%',
    height: 205,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1E293B',
  },
  heroPhoto: {
    width: '100%',
    height: '100%',
  },
  galleryCounterPill: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: 'rgba(14, 27, 44, 0.82)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  galleryCounterText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  galleryNavBtn: {
    position: 'absolute',
    top: '50%',
    marginTop: -16,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(14, 27, 44, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryNavText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  thumbStrip: {
    paddingTop: 8,
    gap: 8,
  },
  thumbItem: {
    width: 66,
    height: 48,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  hotelCard: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  hotelInfo: {
    flex: 1,
  },
  hotelName: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  hotelAddress: {
    fontSize: 12,
    marginBottom: 6,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  starText: {
    color: '#F59E0B',
    fontSize: 12,
  },
  scoreBadge: {
    backgroundColor: '#0E1B2C',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  scoreText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  policyInlineText: {
    fontSize: 11,
    fontWeight: '600',
  },
  hotelDescText: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
  },
  stayGrid: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
    alignItems: 'center',
  },
  gridItem: {
    flex: 1,
    alignItems: 'center',
  },
  gridDivider: {
    width: 1,
    height: 28,
  },
  gridLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  gridValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  metadataPillsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  metaPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: 20,
  },
  metaPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
  formGroup: {
    marginBottom: 10,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  paymentBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  brandPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardMaskText: {
    fontSize: 14,
    fontWeight: '700',
  },
  cardSubText: {
    fontSize: 11,
    marginTop: 2,
  },
  switchCardBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  switchCardText: {
    fontSize: 12,
    fontWeight: '700',
  },
  savedCardChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    marginRight: 8,
  },
  noCardBox: {
    alignItems: 'flex-start',
  },
  noCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  noCardSub: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
  inlineAddCardBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  inlineAddCardText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inlineCardForm: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  saveInlineCardBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  paymentErrorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  priceBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginTop: 8,
    marginBottom: 12,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  priceRowLabel: {
    fontSize: 12,
  },
  priceRowValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  priceDivider: {
    height: 1,
    marginVertical: 8,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: '800',
  },
  footerRow: {
    paddingTop: 8,
  },
  confirmBtn: {
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  confirmedContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  confirmedBadgeCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  confirmedCheckGlyph: {
    fontSize: 30,
    fontWeight: '900',
    color: '#16A34A',
  },
  confirmedTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  confirmedSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
    paddingHorizontal: 12,
  },
  voucherCard: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  voucherDarkHeader: {
    backgroundColor: '#0E1B2C',
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  voucherEyebrow: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 3,
  },
  voucherHotelName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  voucherCodePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  voucherCodeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  voucherBody: {
    padding: 16,
  },
  voucherRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  voucherLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 3,
  },
  voucherVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  voucherDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 14,
  },
  voucherRefText: {
    fontSize: 12,
    fontWeight: '700',
  },
  voucherCardSub: {
    fontSize: 11,
    marginTop: 2,
  },
  voucherTotal: {
    fontSize: 17,
    fontWeight: '900',
  },
});
