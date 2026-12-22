import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money } from '../utils/format'

export type AnalyticsSummary = {
  range: string
  revenue: number
  orders: number
  customers: number
  newCustomers: number
  products: number
  lowStock: number
  outOfStock: number
  visitors: number
  pageViews: number
  conversionRate: number
  averageOrderValue: number
  pendingOrders: number
  completedOrders: number
  cancelledOrders: number
  dailySales: { date: string; revenue: number; orders: number }[]
  dailyVisitors: { date: string; visitors: number }[]
}

export default function AdminAnalytics({ stats, range, setRange }: { stats: AnalyticsSummary; range: string; setRange: (range: string) => void }) {
  return <section className="analytics-view">
    <div className="analytics-filter">
      <label>Reporting period<select value={range} onChange={event => setRange(event.target.value)}><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="month">This month</option><option value="year">This year</option></select></label>
      <div><span>Average order</span><strong>{money(stats.averageOrderValue)}</strong><span>Conversion</span><strong>{stats.conversionRate}%</strong><span>New customers</span><strong>{stats.newCustomers}</strong><span>Out of stock</span><strong>{stats.outOfStock}</strong></div>
    </div>
    <div className="analytics-charts">
      <article><h2>Revenue and orders</h2><div className="chart-frame"><ResponsiveContainer width="100%" height="100%"><AreaChart data={stats.dailySales}><CartesianGrid strokeDasharray="3 3" stroke="#dedbd3"/><XAxis dataKey="date" tick={{fontSize:10}}/><YAxis yAxisId="revenue" tick={{fontSize:10}}/><YAxis yAxisId="orders" orientation="right" tick={{fontSize:10}}/><Tooltip/><Area yAxisId="revenue" type="monotone" dataKey="revenue" stroke="#5d6451" fill="#c9cfbc"/><Area yAxisId="orders" type="monotone" dataKey="orders" stroke="#a56f52" fill="#ecd9c9"/></AreaChart></ResponsiveContainer></div></article>
      <article><h2>Unique visitors</h2><div className="chart-frame"><ResponsiveContainer width="100%" height="100%"><BarChart data={stats.dailyVisitors}><CartesianGrid strokeDasharray="3 3" stroke="#dedbd3"/><XAxis dataKey="date" tick={{fontSize:10}}/><YAxis tick={{fontSize:10}}/><Tooltip/><Bar dataKey="visitors" fill="#5d6451"/></BarChart></ResponsiveContainer></div></article>
    </div>
    <p className="analytics-note">Visitors count unique browser sessions; page views count individual page loads. Conversion uses recorded completed purchase events.</p>
  </section>
}
