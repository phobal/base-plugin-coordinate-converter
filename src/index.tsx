import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { useTranslation } from 'react-i18next'
import { bitable, FieldType, INumberFieldMeta, ITextFieldMeta } from '@lark-base-open/js-sdk'
import { ConfigProvider, Form, Button, Select, Row, Col, Radio } from 'antd'
import gcoord from 'gcoord'
import { useTheme, useAntdLocale } from './hooks'
import './i18n/i18n'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

function App() {
  useTheme()
  const { locale } = useAntdLocale()
  return (
    <ConfigProvider locale={locale}>
      <LoadApp />
    </ConfigProvider>
  )
}

const mapTypeMapping = {
  AMap: gcoord.AMap,
  Baidu: gcoord.BD09,
  QQ: gcoord.GCJ02,
  Google: gcoord.WGS84,
}

type CoordinateType = 'latlng' | 'wkt'

type WktPosition = [number, number]
type WktPointGeometry = { type: 'Point'; coordinates: WktPosition }
type WktLineStringGeometry = { type: 'LineString'; coordinates: WktPosition[] }
type WktPolygonGeometry = { type: 'Polygon'; coordinates: WktPosition[][] }
type WktMultiPointGeometry = { type: 'MultiPoint'; coordinates: WktPosition[] }
type WktMultiLineStringGeometry = { type: 'MultiLineString'; coordinates: WktPosition[][] }
type WktMultiPolygonGeometry = { type: 'MultiPolygon'; coordinates: WktPosition[][][] }
type WktGeometryCollection = { type: 'GeometryCollection'; geometries: WktGeometry[] }
type WktGeometry =
  | WktPointGeometry
  | WktLineStringGeometry
  | WktPolygonGeometry
  | WktMultiPointGeometry
  | WktMultiLineStringGeometry
  | WktMultiPolygonGeometry
  | WktGeometryCollection

type FormValues = {
  coordinateType: CoordinateType
  inputLongitude?: string
  inputLatitude?: string
  outputLongitude?: string
  outputLatitude?: string
  inputWkt?: string
  outputWkt?: string
  mapType: keyof typeof mapTypeMapping
}

const stripParens = (value: string) => value.trim().replace(/^\(+/, '').replace(/\)+$/, '')

const splitTopLevel = (value: string) => {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (ch === ',' && depth === 0) {
      parts.push(value.slice(start, i))
      start = i + 1
    }
  }
  parts.push(value.slice(start))
  return parts.map((item) => item.trim()).filter(Boolean)
}

const parsePoint = (value: string): WktPosition => {
  const [lng, lat] = value.trim().split(/\s+/).map(Number)
  return [lng, lat]
}

const parseLineString = (value: string): WktPosition[] => value.split(',').map((p) => parsePoint(p))

const parsePolygon = (value: string): WktPosition[][] =>
  splitTopLevel(stripParens(value)).map((ring) => parseLineString(stripParens(ring)))

const parseMultiPoint = (value: string): WktPosition[] => {
  const inner = stripParens(value)
  if (inner.includes('(')) {
    return splitTopLevel(inner).map((p) => parsePoint(stripParens(p)))
  }
  return parseLineString(inner)
}

const parseMultiLineString = (value: string): WktPosition[][] =>
  splitTopLevel(stripParens(value)).map((line) => parseLineString(stripParens(line)))

const parseMultiPolygon = (value: string): WktPosition[][][] =>
  splitTopLevel(stripParens(value)).map((polygon) => parsePolygon(stripParens(polygon)))

const parseWkt = (wkt: string): WktGeometry | null => {
  const normalized = wkt.trim()
  const typeMatch = normalized.match(/^(\w+)/)
  if (!typeMatch) return null
  const type = typeMatch[1].toUpperCase()
  const body = normalized.slice(typeMatch[0].length).trim()
  switch (type) {
    case 'POINT':
      return { type: 'Point', coordinates: parsePoint(stripParens(body)) }
    case 'LINESTRING':
      return { type: 'LineString', coordinates: parseLineString(stripParens(body)) }
    case 'POLYGON':
      return { type: 'Polygon', coordinates: parsePolygon(body) }
    case 'MULTIPOINT':
      return { type: 'MultiPoint', coordinates: parseMultiPoint(body) }
    case 'MULTILINESTRING':
      return { type: 'MultiLineString', coordinates: parseMultiLineString(body) }
    case 'MULTIPOLYGON':
      return { type: 'MultiPolygon', coordinates: parseMultiPolygon(body) }
    case 'GEOMETRYCOLLECTION': {
      const geometries = splitTopLevel(stripParens(body))
        .map((item) => parseWkt(item))
        .filter(Boolean) as WktGeometry[]
      return { type: 'GeometryCollection', geometries }
    }
    default:
      return null
  }
}

const positionToWkt = (position: WktPosition) => `${position[0]} ${position[1]}`
const lineStringToWkt = (positions: WktPosition[]) => positions.map(positionToWkt).join(', ')
const polygonToWkt = (rings: WktPosition[][]) => rings.map((ring) => `${lineStringToWkt(ring)}`).join(', ')

const geometryToWkt = (geometry: WktGeometry): string => {
  switch (geometry.type) {
    case 'Point':
      return `POINT(${positionToWkt(geometry.coordinates)})`
    case 'LineString':
      return `LINESTRING(${lineStringToWkt(geometry.coordinates)})`
    case 'Polygon':
      return `POLYGON((${polygonToWkt(geometry.coordinates)}))`
    case 'MultiPoint':
      return `MULTIPOINT(${geometry.coordinates.map((p) => `(${positionToWkt(p)})`).join(', ')})`
    case 'MultiLineString':
      return `MULTILINESTRING(${geometry.coordinates.map((line) => `(${lineStringToWkt(line)})`).join(', ')})`
    case 'MultiPolygon':
      return `MULTIPOLYGON(${geometry.coordinates.map((polygon) => `(${polygonToWkt(polygon)})`).join(', ')})`
    case 'GeometryCollection':
      return `GEOMETRYCOLLECTION(${geometry.geometries.map((g) => geometryToWkt(g)).join(', ')})`
    default:
      return ''
  }
}

function LoadApp() {
  const [numberMetaList, setNumberMetaList] = useState<INumberFieldMeta[]>([])
  const [textMetaList, setTextMetaList] = useState<ITextFieldMeta[]>([])
  const [form] = Form.useForm()
  const { t } = useTranslation()
  const coordinateType = Form.useWatch<CoordinateType>('coordinateType', form) || 'latlng'

  useEffect(() => {
    const fn = async () => {
      const table = await bitable.base.getActiveTable()
      const numberList = await table.getFieldMetaListByType<INumberFieldMeta>(FieldType.Number)
      const textList = await table.getFieldMetaListByType<ITextFieldMeta>(FieldType.Text)
      setNumberMetaList(numberList)
      setTextMetaList(textList)
    }
    fn()
  }, [])

  const formatFieldMetaList = (metaList: Array<INumberFieldMeta | ITextFieldMeta>) => {
    return metaList.map((meta) => ({ label: meta.name, value: meta.id }))
  }

  const onTransform = async (values: FormValues) => {
    await form.validateFields()
    const { inputLongitude, inputLatitude, outputLongitude, outputLatitude, mapType, coordinateType, inputWkt, outputWkt } =
      values
    const table = await bitable.base.getActiveTable()
    const recordIdList = await table.getRecordIdList()

    if (coordinateType === 'latlng') {
      if (!inputLongitude || !inputLatitude || !outputLongitude || !outputLatitude) return
      const inputLongitudeField = await table.getField(inputLongitude)
      const inputLatitudeField = await table.getField(inputLatitude)
      const outputLongitudeField = await table.getField(outputLongitude)
      const outputLatitudeField = await table.getField(outputLatitude)
      for (const recordId of recordIdList) {
        const inputLongitudeValue = await inputLongitudeField.getValue(recordId)
        const inputLatitudeValue = await inputLatitudeField.getValue(recordId)
        if (!inputLongitudeValue || !inputLatitudeValue) continue
        const [lng, lat] = gcoord.transform(
          [inputLongitudeValue, inputLatitudeValue],
          mapTypeMapping[mapType],
          gcoord.WGS84
        )
        await outputLongitudeField.setValue(recordId, lng)
        await outputLatitudeField.setValue(recordId, lat)
      }
      return
    }

    if (!inputWkt || !outputWkt) return
    const inputWktField = await table.getField(inputWkt)
    const outputWktField = await table.getField(outputWkt)
    for (const recordId of recordIdList) {
      const value = await inputWktField.getCellString(recordId)
      if (!value || typeof value !== 'string') continue
      const geometry = parseWkt(value)
      if (!geometry) continue
      const transformed = gcoord.transform(geometry as any, mapTypeMapping[mapType], gcoord.WGS84) as WktGeometry
      const wktResult = geometryToWkt(transformed)
      if (!wktResult) continue
      await outputWktField.setValue(recordId, wktResult)
    }
  }

  return (
    <Form style={{ padding: 20 }} onFinish={onTransform} form={form} initialValues={{ coordinateType: 'latlng' }}>
      <p style={{ fontSize: 16, fontWeight: 600 }}>{t('input.coordinates.type')}</p>
      <Form.Item
        name="coordinateType"
        required
        rules={[
          {
            required: true,
            message: t('placeholder.coordinate.type'),
          },
        ]}
      >
        <Radio.Group>
          <Radio value="latlng">{t('coordinate.type.latlng')}</Radio>
          <Radio value="wkt">{t('coordinate.type.wkt')}</Radio>
        </Radio.Group>
      </Form.Item>

      <p style={{ fontSize: 16, fontWeight: 600 }}>
        {coordinateType === 'latlng' ? t('input.coordinates.desc') : t('input.coordinates.wkt.desc')}
      </p>
      {coordinateType === 'latlng' ? (
        <Row justify="space-between" gutter={20}>
          <Col span={12}>
            <Form.Item
              required
              label={t('input.coordinates.longitude')}
              name="inputLongitude"
              rules={[
                {
                  required: true,
                  message: t('placeholder.longitude'),
                },
              ]}
              preserve={false}
            >
              <Select allowClear style={{ width: '100%' }} options={formatFieldMetaList(numberMetaList)} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              required
              name={'inputLatitude'}
              label={t('input.coordinates.latitude')}
              rules={[
                {
                  required: true,
                  message: t('placeholder.latitude'),
                },
              ]}
              preserve={false}
            >
              <Select allowClear style={{ width: '100%' }} options={formatFieldMetaList(numberMetaList)} />
            </Form.Item>
          </Col>
        </Row>
      ) : (
        <Form.Item
          required
          name="inputWkt"
          label={t('input.coordinates.wktField')}
          rules={[
            {
              required: true,
              message: t('placeholder.wkt'),
            },
          ]}
          preserve={false}
        >
          <Select allowClear style={{ width: '100%' }} options={formatFieldMetaList(textMetaList)} />
        </Form.Item>
      )}

      <p style={{ fontSize: 16, fontWeight: 600 }}>{t('input.coordinates.from')}</p>
      <Form.Item
        name="mapType"
        required
        rules={[
          {
            required: true,
            message: t('placeholder.from'),
          },
        ]}
      >
        <Radio.Group>
          <Radio value="AMap">{t('from.gaode')}</Radio>
          <Radio value="Baidu">{t('from.baidu')}</Radio>
          <Radio value="QQ">{t('from.tencent')}</Radio>
          <Radio value="Google">{t('from.google')}</Radio>
        </Radio.Group>
      </Form.Item>
      <p style={{ fontSize: 16, fontWeight: 600 }}>
        {coordinateType === 'latlng' ? t('input.coordinates.to') : t('input.coordinates.to.wkt')}
      </p>
      {coordinateType === 'latlng' ? (
        <Row justify="space-between" gutter={20}>
          <Col span={12}>
            <Form.Item
              label={t('output.coordinates.longitude')}
              required
              name="outputLongitude"
              rules={[
                {
                  required: true,
                  message: t('placeholder.longitude'),
                },
              ]}
              preserve={false}
            >
              <Select allowClear style={{ width: '100%' }} options={formatFieldMetaList(numberMetaList)} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label={t('output.coordinates.latitude')}
              name="outputLatitude"
              required
              rules={[
                {
                  required: true,
                  message: t('placeholder.latitude'),
                },
              ]}
              preserve={false}
            >
              <Select allowClear style={{ width: '100%' }} options={formatFieldMetaList(numberMetaList)} />
            </Form.Item>
          </Col>
        </Row>
      ) : (
        <Form.Item
          label={t('output.coordinates.wktField')}
          name="outputWkt"
          required
          rules={[
            {
              required: true,
              message: t('placeholder.wkt'),
            },
          ]}
          preserve={false}
        >
          <Select allowClear style={{ width: '100%' }} options={formatFieldMetaList(textMetaList)} />
        </Form.Item>
      )}
      <Form.Item>
        <Button type="primary" htmlType="submit">
          {t('btn.translate')}
        </Button>
        <p>{t('btn.desc')}</p>
      </Form.Item>
    </Form>
  )
}
