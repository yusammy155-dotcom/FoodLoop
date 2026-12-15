const BASE = '/api'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || `HTTP ${res.status}`)
  }
  return res.json()
}

export interface Ingredient {
  id: number
  name: string
  category: string
  quantity: number
  unit: string
  purchase_date: string
  expiry_date: string
  storage_location: string
  storage_method: string
  days_left: number
  status: '正常' | '即将临期' | '临期' | '已过期'
}

export interface Recipe {
  id: number
  name: string
  category: string
  taste: string
  difficulty: number
  cooking_time: number
  ingredients: [string, number, string][]
  steps: string
  score: number
  coverage: number
  near_used: number
  missing: { name: string; need: number; unit: string }[]
  reason: string
}

export interface ShoppingItem {
  id: number
  name: string
  quantity: number
  unit: string
  source_recipe: string | null
  checked: number
}

export const api = {
  listIngredients: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString()
    return req<Ingredient[]>(`/ingredients${qs ? '?' + qs : ''}`)
  },
  ingredientStats: () => req<{ total: number; near_expiring: number }>('/ingredients/stats'),
  createIngredient: (body: Omit<Ingredient, 'id' | 'days_left' | 'status'>) =>
    req<{ id: number }>('/ingredients', { method: 'POST', body: JSON.stringify(body) }),
  updateIngredient: (id: number, body: Omit<Ingredient, 'id' | 'days_left' | 'status'>) =>
    req<{ ok: boolean }>(`/ingredients/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  patchQuantity: (id: number, quantity: number) =>
    req<{ ok: boolean }>(`/ingredients/${id}/quantity`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
  deleteIngredient: (id: number) =>
    req<{ ok: boolean }>(`/ingredients/${id}`, { method: 'DELETE' }),

  recommendRecipes: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString()
    return req<Recipe[]>(`/recipes/recommend${qs ? '?' + qs : ''}`)
  },
  addRecipeToShopping: (recipeId: number) =>
    req<{ added: any[] }>('/recipes/add-to-shopping', { method: 'POST', body: JSON.stringify({ recipe_id: recipeId }) }),

  shoppingList: () => req<ShoppingItem[]>('/shopping'),
  updateShoppingQty: (id: number, quantity: number) =>
    req<{ ok: boolean }>(`/shopping/${id}`, { method: 'PUT', body: JSON.stringify({ quantity }) }),
  toggleShopping: (id: number) =>
    req<{ ok: boolean }>(`/shopping/${id}/toggle`, { method: 'PATCH' }),
  deleteShopping: (id: number) =>
    req<{ ok: boolean }>(`/shopping/${id}`, { method: 'DELETE' }),
  checkIn: () =>
    req<{ added: any[]; count: number }>('/shopping/check-in', { method: 'PATCH' }),

  stats: () => req<StatsData>('/stats'),
  pet: () => req<PetState>('/pet'),

  diaryList: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString()
    return req<CookingLog[]>(`/diary${qs ? '?' + qs : ''}`)
  },
  diaryCreate: (formData: FormData) =>
    fetch('/api/diary', { method: 'POST', body: formData }).then(r => r.json()),
  diaryDelete: (id: number) =>
    req<{ ok: boolean }>(`/diary/${id}`, { method: 'DELETE' }),

  suggest: (category: string) =>
    req<{ shelf_days: number; expiry_date: string; storage_location: string }>(
      `/suggest?category=${encodeURIComponent(category)}`
    ),
  recipesSearch: (q: string) =>
    req<any[]>(`/recipes/search?q=${encodeURIComponent(q)}`),
  createRecipe: (body: any) =>
    req<{ id: number; name: string }>('/recipes', { method: 'POST', body: JSON.stringify(body) }),
  eatIngredient: (id: number) =>
    req<{ ok: boolean; action: string; effect: string }>(`/ingredients/${id}/eat`, { method: 'PATCH' }),
  discardIngredient: (id: number) =>
    req<{ ok: boolean; action: string; effect: string }>(`/ingredients/${id}/discard`, { method: 'PATCH' }),
  statsRange: (range: string) => req<StatsData>(`/stats?range=${range}`),
}

export interface CookingLog {
  id: number
  recipe_id: number | null
  recipe_name: string
  photo_path: string | null
  cooked_date: string
  rating: number
  comment: string | null
  ingredients_used: string   // JSON string
  created_at: string
}

export interface StatsData {
  current_stock_count: number
  cooked: number
  wasted: number
  utilization: number
  estimated_loss_yuan: number
  by_category: Record<string, { cooked: number; wasted: number }>
  trend_7d: { date: string; cooked: number; wasted: number }[]
}

export interface PetState {
  xp: number
  level: number
  xp_in_level: number
  energy: number
  mood: '开心' | '健康' | '疲惫' | '生病'
  reasons: string[]
  near_count: number
}
