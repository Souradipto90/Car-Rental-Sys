const SUPABASE_URL = 'https://clqfwigcjptjbnqaulkh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_GT6LZuaK3CpQDtEvJDRWhw_TSvIfTAN';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const FALLBACK_CARS = [
  { id: 'demo-1', model: 'Innova Crysta', brand: 'Toyota', reg_number: 'WB01AB1234', category: 'SUV', rate_per_day: 1800, is_available: true },
  { id: 'demo-2', model: 'City', brand: 'Honda', reg_number: 'WB04GH3456', category: 'Sedan', rate_per_day: 1600, is_available: true },
  { id: 'demo-3', model: 'Swift', brand: 'Maruti Suzuki', reg_number: 'WB03EF9012', category: 'Hatchback', rate_per_day: 1100, is_available: true }
];

let currentUser = null;
let currentRole = 'guest';
let isAdmin = false;
let availableCarsCache = [];
let selectedCar = null;
let searchParams = {};
let selectedRating = 0;

/* --- COLLAGE IMAGE FALLBACK --- */
const collageImg = document.getElementById('collageImg');
if (collageImg) {
  collageImg.addEventListener('error', () => {
    collageImg.parentElement.classList.add('no-image');
  });
}

function showBanner(msg, ok = false) {
  const b = document.getElementById('banner');
  b.textContent = msg;
  b.classList.toggle('ok', ok);
  b.classList.remove('hidden');
}

function hideBanner() {
  document.getElementById('banner').classList.add('hidden');
}

function setHeroNotice(msg) {
  const notice = document.getElementById('heroNotice');
  if (!msg) {
    notice.textContent = '';
    notice.classList.add('hidden');
    return;
  }
  notice.textContent = msg;
  notice.classList.remove('hidden');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* --- VIEW SWITCHING & ROLE ACCESS --- */
function selectView(view) {
  if ((view === 'admin' || view === 'admin-reviews') && !isAdmin) {
    view = 'customer';
  }
  if (view === 'review' && isAdmin) {
    view = 'admin-reviews';
  }

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });

  document.querySelectorAll('.view-section').forEach(sec => {
    sec.classList.add('hidden');
  });

  const target = document.getElementById(`view-${view}`);
  if (target) target.classList.remove('hidden');

  if (view === 'admin' && isAdmin) {
    loadAdminData();
  } else if (view === 'admin-reviews' && isAdmin) {
    loadAdminReviews();
  }
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    selectView(btn.dataset.view);
  });
});

function applyRoleLayout() {
  const loginScreen = document.getElementById('loginScreen');
  const appShell = document.getElementById('appShell');

  if (!currentUser) {
    loginScreen.classList.remove('hidden');
    appShell.classList.add('hidden');
    return;
  }

  loginScreen.classList.add('hidden');
  appShell.classList.remove('hidden');

  document.querySelectorAll('.admin-only').forEach(el => {
    el.classList.toggle('hidden', !isAdmin);
  });

  document.querySelectorAll('.customer-only').forEach(el => {
    el.classList.toggle('hidden', isAdmin);
  });

  const activeTab = document.querySelector('.tab-btn.active');
  const currentView = activeTab ? activeTab.dataset.view : 'customer';

  if (!isAdmin && (currentView === 'admin' || currentView === 'admin-reviews')) {
    selectView('customer');
  } else if (isAdmin && currentView === 'review') {
    selectView('admin-reviews');
  } else if (isAdmin && currentView === 'admin') {
    loadAdminData();
  } else if (isAdmin && currentView === 'admin-reviews') {
    loadAdminReviews();
  }
}

/* --- AUTH MODAL --- */
const authModal = document.getElementById('authModal');
const authModalError = document.getElementById('authModalError');

function openAuthModal(mode = 'signin') {
  authModalError.textContent = '';
  document.getElementById('authModalTitle').textContent =
    mode === 'signup' ? 'Create Account' : 'Sign In';
  authModal.classList.remove('hidden');
  document.getElementById('authEmail').focus();
}

function closeAuthModal() {
  authModal.classList.add('hidden');
  authModalError.textContent = '';
}

document.getElementById('openAuthModalBtn').addEventListener('click', () => openAuthModal('signin'));
document.getElementById('closeAuthModalBtn').addEventListener('click', closeAuthModal);

authModal.addEventListener('click', (e) => {
  if (e.target === authModal) closeAuthModal();
});

/* --- SUPABASE AUTH --- */
async function refreshAuthState() {
  const { data } = await db.auth.getUser();
  currentUser = data?.user || null;
  const statusEl = document.getElementById('authStatus');

  if (!currentUser) {
    currentRole = 'guest';
    isAdmin = false;
    statusEl.textContent = 'Guest';
    applyRoleLayout();
    return;
  }

  const { data: profile } = await db
    .from('profiles')
    .select('role, full_name')
    .eq('id', currentUser.id)
    .single();

  currentRole = (profile?.role || 'customer').toLowerCase();
  isAdmin = currentRole === 'admin' || currentRole === 'manager';
  statusEl.textContent = `${currentUser.email} (${currentRole})`;
  applyRoleLayout();
}

document.getElementById('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideBanner();
  authModalError.textContent = '';

  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;

  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    authModalError.textContent = error.message;
    return;
  }

  closeAuthModal();
  setHeroNotice('');
  await refreshAuthState();
  selectView('customer');
  showBanner('Signed in successfully.', true);
});

document.getElementById('signupSubmitBtn').addEventListener('click', async () => {
  hideBanner();
  authModalError.textContent = '';

  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;

  if (!email || !password) {
    authModalError.textContent = 'Please enter both email and password.';
    return;
  }

  const { data, error } = await db.auth.signUp({ email, password });
  if (error) {
    authModalError.textContent = error.message;
    return;
  }

  if (data.user) {
    await db.from('profiles').upsert({
      id: data.user.id,
      full_name: email.split('@')[0],
      role: 'customer'
    });
  }

  closeAuthModal();
  await refreshAuthState();
  if (currentUser) {
    selectView('customer');
    showBanner('Account created and signed in.', true);
  } else {
    setHeroNotice('Account created. Check your email if confirmation is enabled, then click Login.');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await db.auth.signOut();
  hideBanner();
  await refreshAuthState();
  setHeroNotice('You have signed out.');
});

/* --- CUSTOMER SEARCH & BOOKING --- */
document.getElementById('searchCarsBtn').addEventListener('click', async () => {
  const location = document.getElementById('location').value.trim();
  const destination = document.getElementById('destination').value.trim() || location;
  const pickup = document.getElementById('pickup').value;
  const returnDate = document.getElementById('returnDate').value;
  const errEl = document.getElementById('searchError');

  if (!location || !pickup || !returnDate) {
    errEl.textContent = 'Please enter pickup location, pickup date, and return date.';
    return;
  }
  const diffDays = Math.ceil((new Date(returnDate) - new Date(pickup)) / (1000 * 60 * 60 * 24));
  if (diffDays < 1) {
    errEl.textContent = 'Return date must be at least 1 day after pickup date.';
    return;
  }
  errEl.textContent = '';
  searchParams = { location, destination, pickup, returnDate, days: diffDays };

  const { data: cars, error } = await db
    .from('cars')
    .select('*')
    .eq('is_available', true);

  if (currentUser) {
    if (error) {
      errEl.textContent = `Could not load cars from Supabase: ${error.message}`;
      return;
    }
    if (!cars || cars.length === 0) {
      errEl.textContent = 'No available cars found in Supabase right now.';
      return;
    }
    availableCarsCache = cars;
  } else {
    availableCarsCache = (!error && cars && cars.length > 0) ? cars : FALLBACK_CARS;
  }

  document.getElementById('searchPage').classList.add('hidden');
  document.getElementById('carsPage').classList.remove('hidden');
  renderCustomerCars();
});

function renderCustomerCars() {
  const list = document.getElementById('carsList');
  list.innerHTML = availableCarsCache.map((car, idx) => `
    <div class="car-card">
      <div>
        <h3>${escapeHtml(car.brand ? car.brand + ' ' : '')}${escapeHtml(car.model)}</h3>
        <p class="muted">${escapeHtml(car.category)} • Plate: ${escapeHtml(car.reg_number || car.plate_number || 'N/A')}</p>
        <strong>₹${car.rate_per_day} / day</strong> (Est. ₹${Number(car.rate_per_day) * searchParams.days} for ${searchParams.days} day(s))
      </div>
      <button type="button" onclick="chooseCar(${idx})">Select</button>
    </div>
  `).join('');
}

window.chooseCar = function (idx) {
  selectedCar = availableCarsCache[idx];
  document.getElementById('bookingError').textContent = '';
  document.getElementById('carsPage').classList.add('hidden');
  document.getElementById('bookingPage').classList.remove('hidden');
  document.getElementById('selectedCarSummary').innerHTML = `
    <strong>${escapeHtml(selectedCar.brand ? selectedCar.brand + ' ' : '')}${escapeHtml(selectedCar.model)}</strong><br/>
    Route: ${escapeHtml(searchParams.location)} → ${escapeHtml(searchParams.destination)}<br/>
    Dates: ${escapeHtml(searchParams.pickup)} to ${escapeHtml(searchParams.returnDate)} (${searchParams.days} day(s))<br/>
    Total Estimate: <strong>₹${Number(selectedCar.rate_per_day) * searchParams.days}</strong>
  `;
};

document.getElementById('backToSearchBtn').addEventListener('click', () => {
  document.getElementById('carsPage').classList.add('hidden');
  document.getElementById('searchPage').classList.remove('hidden');
});

document.getElementById('confirmBookingBtn').addEventListener('click', async () => {
  const name = document.getElementById('custName').value.trim();
  const phone = document.getElementById('custPhone').value.trim();
  const errEl = document.getElementById('bookingError');

  if (!name || !phone) {
    errEl.textContent = 'Please enter your name and phone number.';
    return;
  }
  if (!currentUser) {
    errEl.textContent = 'You must be signed in to save a booking to Supabase.';
    return;
  }
  if (typeof selectedCar?.id !== 'number') {
    errEl.textContent = 'Selected vehicle is not a live database record. Please search again.';
    return;
  }
  errEl.textContent = '';
  hideBanner();

  const totalAmount = Number(selectedCar.rate_per_day) * searchParams.days;

  const { data: bookingRow, error: bookingErr } = await db
    .from('bookings')
    .insert({
      customer_id: currentUser.id,
      car_id: selectedCar.id,
      pickup_location: `${searchParams.location} (${name}, ${phone})`,
      destination_location: searchParams.destination,
      days: searchParams.days,
      status: 'pending'
    })
    .select()
    .single();

  if (bookingErr || !bookingRow) {
    errEl.textContent = `Booking failed: ${bookingErr?.message || 'No booking row returned.'}`;
    return;
  }

  const { error: billErr } = await db.from('payments_bills').insert({
    booking_id: bookingRow.id,
    total_amount: totalAmount,
    payment_status: 'unpaid',
    bill_number: `BILL-${bookingRow.id}-${Date.now().toString().slice(-4)}`
  });

  if (billErr) {
    errEl.textContent = `Booking #${bookingRow.id} saved, but bill creation failed: ${billErr.message}`;
    return;
  }

  const { error: carErr } = await db
    .from('cars')
    .update({ is_available: false })
    .eq('id', selectedCar.id);

  if (carErr) {
    showBanner(`Booking #${bookingRow.id} saved, but car availability update failed: ${carErr.message}`, false);
  } else {
    showBanner(`Booking #${bookingRow.id} saved to Supabase.`, true);
  }

  const bookingRef = `BOOK-${bookingRow.id}`;
  document.getElementById('bookingPage').classList.add('hidden');
  document.getElementById('confirmationPage').classList.remove('hidden');
  document.getElementById('confirmationDetails').innerHTML = `
    <p><strong>Reference:</strong> ${escapeHtml(bookingRef)}</p>
    <p><strong>Customer:</strong> ${escapeHtml(name)} (${escapeHtml(phone)})</p>
    <p><strong>Vehicle:</strong> ${escapeHtml(selectedCar.model)}</p>
    <p><strong>Pickup → Destination:</strong> ${escapeHtml(searchParams.location)} → ${escapeHtml(searchParams.destination)}</p>
    <p><strong>Total Amount:</strong> ₹${totalAmount}</p>
  `;
});

document.getElementById('resetBookingBtn').addEventListener('click', () => {
  selectedCar = null;
  document.getElementById('custName').value = '';
  document.getElementById('custPhone').value = '';
  document.getElementById('bookingError').textContent = '';
  document.getElementById('confirmationPage').classList.add('hidden');
  document.getElementById('searchPage').classList.remove('hidden');
});

/* --- ADMIN / MANAGER INVENTORY & BOOKINGS --- */
async function loadAdminData() {
  if (!isAdmin) return;

  const { data: cars, error: carsErr } = await db.from('cars').select('*').order('id', { ascending: false });
  if (carsErr) showBanner(`Could not load cars: ${carsErr.message}`, false);
  const list = cars || [];

  const total = list.length;
  const available = list.filter(c => c.is_available).length;
  const booked = list.filter(c => !c.is_available).length;

  document.getElementById('statTotal').textContent = total;
  document.getElementById('statAvailable').textContent = available;
  document.getElementById('statBooked').textContent = booked;
  document.getElementById('statMaintenance').textContent = 0;

  document.getElementById('adminCarsBody').innerHTML = list.map(c => `
    <tr>
      <td>${escapeHtml(c.brand ? c.brand + ' ' : '')}${escapeHtml(c.model)}</td>
      <td>${escapeHtml(c.reg_number || c.plate_number || '')}</td>
      <td>${escapeHtml(c.category)}</td>
      <td>₹${c.rate_per_day}</td>
      <td>${c.is_available ? 'Available' : 'Booked'}</td>
      <td><button type="button" class="small-btn secondary" onclick="toggleCarAvail(${c.id}, ${!c.is_available})">Toggle Avail</button></td>
    </tr>
  `).join('') || '<tr><td colspan="6">No cars in Supabase yet.</td></tr>';

  const { data: bookings, error: bookingsErr } = await db
    .from('bookings')
    .select('*, payments_bills(id, total_amount, payment_status, bill_number)')
    .order('id', { ascending: false });

  if (bookingsErr) {
    showBanner(`Could not load bookings: ${bookingsErr.message}`, false);
  }

  document.getElementById('adminBookingsBody').innerHTML = (bookings || []).map(b => {
    const bill = Array.isArray(b.payments_bills) ? b.payments_bills[0] : b.payments_bills;
    return `
      <tr>
        <td>#${b.id}</td>
        <td>${escapeHtml(b.pickup_location)} → ${escapeHtml(b.destination_location)}</td>
        <td>${b.days}</td>
        <td>${escapeHtml(b.status)}</td>
        <td>
          ${bill ? `${escapeHtml(bill.bill_number)} (₹${bill.total_amount} - ${escapeHtml(bill.payment_status)})` : 'No bill'}
          ${bill && bill.payment_status !== 'paid'
            ? `<button type="button" class="small-btn success-btn" onclick="markBillPaid(${bill.id})">Mark Paid</button>`
            : ''}
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="5">No bookings visible.</td></tr>';
}

/* --- ADMIN / MANAGER REVIEWS LIST --- */
async function loadAdminReviews() {
  if (!isAdmin) return;

  const tbody = document.getElementById('adminReviewsBody');
  const { data: reviews, error } = await db
    .from('reviews')
    .select('*')
    .order('id', { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5">Could not load reviews: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  tbody.innerHTML = (reviews || []).map(r => {
    const count = Math.max(0, Math.min(5, Number(r.rating) || 0));
    const starText = '★'.repeat(count) + '☆'.repeat(5 - count);
    const created = r.created_at ? new Date(r.created_at).toLocaleString() : '—';
    return `
      <tr>
        <td>#${r.id}</td>
        <td>${escapeHtml(r.rental_code || '—')}</td>
        <td><span class="rating-stars" aria-label="${count} out of 5 stars">${starText}</span> (${count}/5)</td>
        <td>${escapeHtml(r.comment || 'No comment')}</td>
        <td>${escapeHtml(created)}</td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="5">No customer reviews yet.</td></tr>';
}

document.getElementById('refreshInventoryBtn').addEventListener('click', loadAdminData);
document.getElementById('refreshReviewsBtn').addEventListener('click', loadAdminReviews);

document.getElementById('carForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!isAdmin) return showBanner('Admin or manager access required.');
  hideBanner();

  const payload = {
    model: document.getElementById('carModel').value.trim(),
    brand: document.getElementById('carBrand').value.trim(),
    reg_number: document.getElementById('carRegNo').value.trim().toUpperCase(),
    category: document.getElementById('carCategory').value,
    rate_per_day: parseFloat(document.getElementById('carRate').value),
    is_available: document.getElementById('carStatus').value === 'Available'
  };

  const { error } = await db.from('cars').insert(payload);
  if (error) return showBanner(`Could not add car: ${error.message}`);
  e.target.reset();
  showBanner('Vehicle added to Supabase!', true);
  loadAdminData();
});

window.toggleCarAvail = async function (id, nextAvail) {
  if (!isAdmin) return;
  const { error } = await db.from('cars').update({ is_available: nextAvail }).eq('id', id);
  if (error) return showBanner(error.message);
  loadAdminData();
};

window.markBillPaid = async function (billId) {
  if (!isAdmin) return;
  const { error } = await db
    .from('payments_bills')
    .update({ payment_status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', billId);
  if (error) return showBanner(error.message);
  loadAdminData();
};

/* --- CUSTOMER REVIEW MODULE --- */
const stars = document.querySelectorAll('#starRow .star');
stars.forEach(star => {
  const val = Number(star.dataset.value);
  star.addEventListener('click', () => {
    selectedRating = val;
    document.getElementById('rating-value').value = val;
    stars.forEach(s => s.classList.toggle('active', Number(s.dataset.value) <= val));
  });
  star.addEventListener('mouseenter', () => {
    stars.forEach(s => s.classList.toggle('hover', Number(s.dataset.value) <= val));
  });
  star.addEventListener('mouseleave', () => {
    stars.forEach(s => s.classList.remove('hover'));
  });
});

document.getElementById('give-rating-btn').addEventListener('click', () => {
  document.getElementById('step-1').classList.add('hidden');
  document.getElementById('step-2').classList.remove('hidden');
});

document.getElementById('review-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideBanner();
  if (isAdmin) return;

  const rating = Number(document.getElementById('rating-value').value);
  const rentalCode = document.getElementById('rental-id').value.trim();
  const comment = document.getElementById('comment').value.trim();

  if (rating < 1 || rating > 5) return showBanner('Please select a 1–5 star rating.');
  if (rentalCode.length < 3) return showBanner('Rental reference code must be at least 3 characters.');
  if (comment.length > 0 && comment.length < 5) return showBanner('Comment must be at least 5 characters or left blank.');
  if (!currentUser) return showBanner('You must be signed in to submit a review.');

  const { error } = await db.from('reviews').insert({
    rental_code: rentalCode,
    rating,
    comment,
    created_by: currentUser.id
  });
  if (error) return showBanner(`Could not submit review: ${error.message}`);

  showBanner('Review saved to Supabase!', true);
  document.getElementById('step-2').classList.add('hidden');
  document.getElementById('step-success').classList.remove('hidden');
});

document.getElementById('resetReviewBtn').addEventListener('click', () => {
  document.getElementById('step-success').classList.add('hidden');
  document.getElementById('step-1').classList.remove('hidden');
  document.getElementById('review-form').reset();
  document.getElementById('rating-value').value = '0';
  selectedRating = 0;
  stars.forEach(s => s.classList.remove('active'));
});

refreshAuthState();

